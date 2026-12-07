/**
 * Support chat between a student and the admin team ("WeReUse Support").
 *
 * Student:  GET  /api/support                 my conversation + messages (?before= for older ones)
 *           GET  /api/support/unread-count    replies I have not seen (navbar badge)
 *           POST /api/support/messages        { text }  - starts the conversation if needed, reopens a closed one
 *           POST /api/support/read
 * Admins:   GET  /api/admin/support           ?status=open|closed|all&search=
 *           GET  /api/admin/support/unread-count
 *           GET  /api/admin/support/:id
 *           POST /api/admin/support/:id/messages   { text }
 *           POST /api/admin/support/:id/read
 *           PATCH /api/admin/support/:id      { status: open|closed }
 */
const mongoose = require('mongoose');
const SupportThread = require('../models/SupportThread');
const SupportMessage = require('../models/SupportMessage');
const User = require('../models/User');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { emitToUser, emitToAdmins } = require('../utils/realtime');
const { parse, supportMessageSchema, supportListSchema, supportMessagesQuerySchema, supportStatusSchema } = require('../utils/validators');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notFound = () => new AppError('Support conversation not found.', 404);
const preview = (text) => String(text).replace(/\s+/g, ' ').trim().slice(0, 140);

/** forAdmin: admins also see which admin wrote a reply; students only see "WeReUse Support" */
function presentMessage(m, { forAdmin = false } = {}) {
  const out = { id: String(m._id), threadId: String(m.thread), from: m.from, text: m.text, createdAt: m.createdAt };
  if (forAdmin && m.from === 'admin') out.adminName = (m.admin && m.admin.name) || 'An admin';
  return out;
}

function presentThread(t, { forAdmin = false } = {}) {
  const base = {
    id: String(t._id),
    status: t.status,
    lastMessage: t.lastMessage && t.lastMessage.at ? { text: t.lastMessage.text, from: t.lastMessage.from, at: t.lastMessage.at } : null,
    unread: forAdmin ? t.unreadAdmin : t.unreadUser,
    theirReadAt: forAdmin ? t.userReadAt : t.adminReadAt, // for "Seen"
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
  if (forAdmin) {
    const u = t.user && t.user._id ? t.user : null;
    base.user = u
      ? {
          id: String(u._id),
          name: u.name,
          email: u.email,
          avatar: u.avatar || null,
          department: u.department || '',
          universityRegNumber: u.universityRegNumber,
          verificationStatus: u.verificationStatus,
          status: u.status,
        }
      : { id: String(t.user), name: 'Deleted account', email: '', avatar: null };
  }
  return base;
}

async function pageOfMessages(threadId, query, opts) {
  const { before, limit } = parse(supportMessagesQuerySchema, query);
  const filter = { thread: threadId };
  if (before) filter._id = { $lt: before };
  const rows = await SupportMessage.find(filter).sort({ _id: -1 }).limit(limit + 1).populate('admin', 'name').lean();
  return { messages: rows.slice(0, limit).reverse().map((m) => presentMessage(m, opts)), hasMore: rows.length > limit };
}

const adminUnreadTotal = async () => {
  const [row] = await SupportThread.aggregate([{ $group: { _id: null, n: { $sum: '$unreadAdmin' } } }]);
  return row ? row.n : 0;
};

// ---------- students ----------

exports.myThread = asyncHandler(async (req, res) => {
  const thread = await SupportThread.findOne({ user: req.user._id }).lean();
  if (!thread) return res.json({ success: true, data: { thread: null, messages: [], hasMore: false } });
  const page = await pageOfMessages(thread._id, req.query, {});
  return res.json({ success: true, data: { thread: presentThread(thread), ...page } });
});

exports.myUnreadCount = asyncHandler(async (req, res) => {
  const thread = await SupportThread.findOne({ user: req.user._id }).select('unreadUser').lean();
  res.json({ success: true, data: { count: thread ? thread.unreadUser : 0 } });
});

exports.sendAsUser = asyncHandler(async (req, res) => {
  const { text } = parse(supportMessageSchema, req.body);
  const now = new Date();
  // one conversation per student (created on the first message); a new message reopens a closed one
  const thread = await SupportThread.findOneAndUpdate(
    { user: req.user._id },
    {
      $setOnInsert: { user: req.user._id },
      $set: { status: 'open', closedBy: null, lastMessage: { text: preview(text), from: 'user', at: now }, userReadAt: now },
      $inc: { unreadAdmin: 1 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const message = await SupportMessage.create({ thread: thread._id, from: 'user', text });

  emitToAdmins('support:message', { threadId: String(thread._id), message: presentMessage(message, { forAdmin: true }) });
  emitToAdmins('support:update', { unread: await adminUnreadTotal() });
  emitToUser(req.user._id, 'support:message', { threadId: String(thread._id), message: presentMessage(message) });

  res.status(201).json({ success: true, data: { thread: presentThread(thread), message: presentMessage(message) } });
});

exports.markReadAsUser = asyncHandler(async (req, res) => {
  const now = new Date();
  const thread = await SupportThread.findOneAndUpdate({ user: req.user._id }, { $set: { unreadUser: 0, userReadAt: now } }, { new: true });
  if (thread) {
    await Notification.updateMany({ userId: req.user._id, type: 'support', isRead: false }, { $set: { isRead: true } });
    emitToAdmins('support:read', { threadId: String(thread._id), readAt: now });
    emitToUser(req.user._id, 'support:update', { unread: 0 });
  }
  res.json({ success: true, data: { readAt: now } });
});

// ---------- admins ----------

exports.adminList = asyncHandler(async (req, res) => {
  const { status, search } = parse(supportListSchema, req.query);
  const filter = {};
  if (status !== 'all') filter.status = status;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const users = await User.find({ $or: [{ name: rx }, { email: rx }, { universityRegNumber: rx }] }).select('_id').limit(200).lean();
    filter.user = { $in: users.map((u) => u._id) };
  }
  const [threads, open, closed, unread] = await Promise.all([
    SupportThread.find(filter)
      .sort({ unreadAdmin: -1, 'lastMessage.at': -1 })
      .limit(200)
      .populate('user', 'name email avatar department universityRegNumber verificationStatus status')
      .lean(),
    SupportThread.countDocuments({ status: 'open' }),
    SupportThread.countDocuments({ status: 'closed' }),
    adminUnreadTotal(),
  ]);
  res.json({ success: true, data: { threads: threads.map((t) => presentThread(t, { forAdmin: true })), counts: { open, closed, all: open + closed, unread } } });
});

exports.adminUnreadCount = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { count: await adminUnreadTotal() } });
});

async function loadThread(id) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const thread = await SupportThread.findById(id).populate('user', 'name email avatar department universityRegNumber verificationStatus status');
  if (!thread) throw notFound();
  return thread;
}

exports.adminGet = asyncHandler(async (req, res) => {
  const thread = await loadThread(req.params.id);
  const page = await pageOfMessages(thread._id, req.query, { forAdmin: true });
  res.json({ success: true, data: { thread: presentThread(thread.toObject(), { forAdmin: true }), ...page } });
});

exports.adminReply = asyncHandler(async (req, res) => {
  const thread = await loadThread(req.params.id);
  if (!thread.user || !thread.user._id) throw new AppError('This student account was deleted.', 409, { code: 'USER_DELETED' });
  const { text } = parse(supportMessageSchema, req.body);
  const now = new Date();
  const message = await SupportMessage.create({ thread: thread._id, from: 'admin', admin: req.user._id, text });
  // answering means the admin team has read everything so far; a reply also reopens a closed conversation
  await SupportThread.updateOne(
    { _id: thread._id },
    { $set: { status: 'open', closedBy: null, lastMessage: { text: preview(text), from: 'admin', at: now }, unreadAdmin: 0, adminReadAt: now }, $inc: { unreadUser: 1 } }
  );
  message.admin = req.user;
  const userId = thread.user._id;

  emitToUser(userId, 'support:message', { threadId: String(thread._id), message: presentMessage(message) });
  emitToUser(userId, 'support:update', { unread: thread.unreadUser + 1 });
  emitToAdmins('support:message', { threadId: String(thread._id), message: presentMessage(message, { forAdmin: true }) });
  emitToAdmins('support:update', { unread: await adminUnreadTotal() });
  try {
    await Notification.deleteMany({ userId, type: 'support', isRead: false }); // one bell item, not one per reply
    await Notification.create({ userId, type: 'support', relatedId: thread._id, message: `WeReUse Support replied: ${preview(text)}`.slice(0, 300) });
    emitToUser(userId, 'notification:new', {});
  } catch (err) {
    console.error('Could not create the support notification:', err.message);
  }

  res.status(201).json({ success: true, data: { message: presentMessage(message, { forAdmin: true }) } });
});

exports.adminMarkRead = asyncHandler(async (req, res) => {
  const thread = await loadThread(req.params.id);
  const now = new Date();
  await SupportThread.updateOne({ _id: thread._id }, { $set: { unreadAdmin: 0, adminReadAt: now } });
  if (thread.user && thread.user._id) emitToUser(thread.user._id, 'support:read', { threadId: String(thread._id), readAt: now });
  emitToAdmins('support:update', { unread: await adminUnreadTotal() });
  res.json({ success: true, data: { readAt: now } });
});

exports.adminSetStatus = asyncHandler(async (req, res) => {
  const thread = await loadThread(req.params.id);
  const { status } = parse(supportStatusSchema, req.body);
  await SupportThread.updateOne({ _id: thread._id }, { $set: { status, closedBy: status === 'closed' ? req.user._id : null } });
  emitToAdmins('support:update', { unread: await adminUnreadTotal() });
  if (thread.user && thread.user._id) emitToUser(thread.user._id, 'support:status', { threadId: String(thread._id), status });
  res.json({ success: true, message: status === 'closed' ? 'Conversation closed. It reopens if the student writes again.' : 'Conversation reopened.' });
});

exports._test = { presentMessage, presentThread };
