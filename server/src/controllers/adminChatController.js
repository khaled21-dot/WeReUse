/**
 * Admin messages: private one-to-one chats between admins (separate from marketplace chats and support).
 *
 *   GET  /api/admin/team-chats                       my chats, newest first
 *   GET  /api/admin/team-chats/unread-count          messages from other admins I have not opened (navbar badge)
 *   GET  /api/admin/team-chats/:adminId              the chat with that admin + messages (?before= for older ones)
 *   POST /api/admin/team-chats/:adminId/messages     { text } - starts the chat on the first message
 *   POST /api/admin/team-chats/:adminId/read
 *
 * Real-time (to the room of each admin involved): adminchat:message { withId, message },
 * adminchat:read { withId, readAt }, adminchat:update { unread }.
 */
const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const User = require('../models/User');
const { staffAccountFor } = require('../utils/staffAccount');
const AdminChat = require('../models/AdminChat');
const AdminChatMessage = require('../models/AdminChatMessage');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { emitToAdmin } = require('../utils/realtime');
const { parse, supportMessageSchema, supportMessagesQuerySchema } = require('../utils/validators');

const PERSON_FIELDS = 'name email avatar adminBadge status';
const preview = (text) => String(text).replace(/\s+/g, ' ').trim().slice(0, 140);
const mapGet = (m, key) => (m instanceof Map ? m.get(key) : m && m[key]);

// profileId: the admin's marketplace profile (/users/:id), opened by clicking their photo or name
const presentAdmin = (a, profileId = null) => ({
  id: String(a._id),
  name: a.name,
  email: a.email,
  avatar: a.avatar || null,
  adminBadge: a.adminBadge || null,
  status: a.status,
  profileId,
});

/** adminId -> the id of their marketplace profile (made the first time it is needed, as everywhere else) */
async function profileIdsFor(admins) {
  const list = admins.filter((a) => a && a.name);
  const ids = new Map(
    (await User.find({ staffOf: { $in: list.map((a) => a._id) } }).select('staffOf').lean()).map((u) => [String(u.staffOf), String(u._id)])
  );
  for (const a of list) {
    if (ids.has(String(a._id))) continue;
    const staff = await staffAccountFor(a);
    if (staff) ids.set(String(a._id), String(staff._id));
  }
  return ids;
}
const profileIdFor = async (admin) => (await profileIdsFor([admin])).get(String(admin._id)) || null;

const presentMessage = (m) => ({ id: String(m._id), from: String(m.from), text: m.text, createdAt: m.createdAt });

/** One chat as seen by admin `me` */
function presentChat(chat, me, other, profileId = null) {
  const meId = String(me);
  const otherId = String(other._id || other);
  return {
    id: String(chat._id),
    with: other && other.name ? presentAdmin(other, profileId) : { id: otherId, name: 'Deleted admin', email: '', avatar: null, adminBadge: null, status: 'disabled', profileId: null },
    lastMessage: chat.lastMessage && chat.lastMessage.at ? { text: chat.lastMessage.text, mine: String(chat.lastMessage.from) === meId, at: chat.lastMessage.at } : null,
    unread: Number(mapGet(chat.unread, meId)) || 0,
    theirReadAt: mapGet(chat.readAt, otherId) || null, // for "Seen"
  };
}

async function unreadTotal(adminId) {
  const field = `$unread.${String(adminId)}`;
  const [row] = await AdminChat.aggregate([
    { $match: { members: new mongoose.Types.ObjectId(String(adminId)) } },
    { $group: { _id: null, n: { $sum: { $ifNull: [field, 0] } } } },
  ]);
  return row ? row.n : 0;
}

/** The other admin of a chat request: must exist and must not be me */
async function loadOther(req) {
  const { adminId } = req.params;
  if (!mongoose.isValidObjectId(adminId)) throw new AppError('Admin not found.', 404);
  if (String(adminId) === String(req.user._id)) throw new AppError('You cannot message yourself.', 400, { code: 'SELF' });
  const other = await Admin.findById(adminId).select(PERSON_FIELDS).lean();
  if (!other) throw new AppError('Admin not found.', 404);
  return other;
}

exports.listChats = asyncHandler(async (req, res) => {
  const me = req.user._id;
  const chats = await AdminChat.find({ members: me }).sort({ 'lastMessage.at': -1 }).limit(200).lean();
  const otherIds = chats.map((c) => c.members.find((m) => String(m) !== String(me)));
  const others = await Admin.find({ _id: { $in: otherIds } }).select(PERSON_FIELDS).lean();
  const byId = new Map(others.map((a) => [String(a._id), a]));
  const profiles = await profileIdsFor(others);
  const list = chats.map((c, i) => presentChat(c, me, byId.get(String(otherIds[i])) || otherIds[i], profiles.get(String(otherIds[i])) || null));
  res.json({ success: true, data: { chats: list, unread: list.reduce((n, c) => n + c.unread, 0) } });
});

exports.unreadCount = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { count: await unreadTotal(req.user._id) } });
});

exports.getChat = asyncHandler(async (req, res) => {
  const other = await loadOther(req);
  const chat = await AdminChat.findOne({ key: AdminChat.keyFor(req.user._id, other._id) }).lean();
  const profileId = await profileIdFor(other);
  if (!chat) return res.json({ success: true, data: { with: presentAdmin(other, profileId), chat: null, messages: [], hasMore: false } });

  const { before, limit } = parse(supportMessagesQuerySchema, req.query);
  const filter = { chat: chat._id };
  if (before) filter._id = { $lt: before };
  const rows = await AdminChatMessage.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
  return res.json({
    success: true,
    data: {
      with: presentAdmin(other, profileId),
      chat: presentChat(chat, req.user._id, other, profileId),
      messages: rows.slice(0, limit).reverse().map(presentMessage),
      hasMore: rows.length > limit,
    },
  });
});

exports.send = asyncHandler(async (req, res) => {
  const other = await loadOther(req);
  if (other.status !== 'active') throw new AppError(`${other.name}'s admin account is disabled, so they cannot receive messages.`, 409, { code: 'ADMIN_DISABLED' });
  const { text } = parse(supportMessageSchema, req.body);

  const me = String(req.user._id);
  const otherId = String(other._id);
  const now = new Date();
  const update = {
    $setOnInsert: { members: [req.user._id, other._id], key: AdminChat.keyFor(me, otherId) },
    $set: { lastMessage: { text: preview(text), from: req.user._id, at: now }, [`readAt.${me}`]: now, [`unread.${me}`]: 0 },
    $inc: { [`unread.${otherId}`]: 1 },
  };
  const upsert = () => AdminChat.findOneAndUpdate({ key: AdminChat.keyFor(me, otherId) }, update, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  let chat;
  try {
    chat = await upsert();
  } catch (err) {
    if (err && err.code === 11000) chat = await upsert(); // both admins wrote the very first message at once
    else throw err;
  }
  const message = await AdminChatMessage.create({ chat: chat._id, from: req.user._id, text });
  const out = presentMessage(message);

  emitToAdmin(otherId, 'adminchat:message', { withId: me, message: out });
  emitToAdmin(otherId, 'adminchat:update', { unread: await unreadTotal(otherId) });
  emitToAdmin(me, 'adminchat:message', { withId: otherId, message: out }); // my other tabs

  res.status(201).json({ success: true, data: { chat: presentChat(chat, me, other, await profileIdFor(other)), message: out } });
});

exports.markRead = asyncHandler(async (req, res) => {
  const other = await loadOther(req);
  const me = String(req.user._id);
  const now = new Date();
  const chat = await AdminChat.findOneAndUpdate({ key: AdminChat.keyFor(me, other._id) }, { $set: { [`unread.${me}`]: 0, [`readAt.${me}`]: now } }, { new: true }).lean();
  if (chat) {
    emitToAdmin(String(other._id), 'adminchat:read', { withId: me, readAt: now });
    emitToAdmin(me, 'adminchat:update', { unread: await unreadTotal(me) });
  }
  res.json({ success: true, data: { readAt: now } });
});
