/**
 * Removing a student account completely: their items (and photos), chats, notifications, ratings,
 * reports, complaints, wallet history, chat keys, support chat, WeReUse AI Assistant chat and private files (ID card, profile photo).
 * Completed orders stay, so the other side keeps their purchase / sale history ("Deleted account").
 */
const User = require('../models/User');
const Listing = require('../models/Listing');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const Rating = require('../models/Rating');
const UserReport = require('../models/UserReport');
const Complaint = require('../models/Complaint');
const WalletTransaction = require('../models/WalletTransaction');
const ChatKey = require('../models/ChatKey');
const SupportThread = require('../models/SupportThread');
const SupportMessage = require('../models/SupportMessage');
const AssistantMessage = require('../models/AssistantMessage');
const { deleteIdCard, deleteAvatar, deleteListingImages } = require('./fileStore');
const { disconnectUser } = require('./realtime');

async function deleteStudentCompletely(userOrId) {
  const user = userOrId && userOrId._id ? userOrId : await User.findById(userOrId);
  if (!user) return false;
  const id = user._id;

  const listings = await Listing.find({ seller: id }).select('images').lean();
  const conversations = await Conversation.find({ $or: [{ buyer: id }, { seller: id }] }).select('_id').lean();
  const conversationIds = conversations.map((c) => c._id);
  // sellers this student rated: their average must be worked out again afterwards
  const ratedSellers = await Rating.find({ buyer: id }).distinct('seller');
  const supportThreads = await SupportThread.find({ user: id }).distinct('_id');

  await Promise.all([
    Listing.deleteMany({ seller: id }),
    Message.deleteMany({ conversation: { $in: conversationIds } }),
    Conversation.deleteMany({ _id: { $in: conversationIds } }),
    Notification.deleteMany({ userId: id }),
    Rating.deleteMany({ $or: [{ seller: id }, { buyer: id }] }),
    UserReport.deleteMany({ $or: [{ reporter: id }, { reported: id }] }),
    Complaint.deleteMany({ user: id }),
    WalletTransaction.deleteMany({ user: id }),
    ChatKey.deleteMany({ user: id }),
    SupportMessage.deleteMany({ thread: { $in: supportThreads } }),
    SupportThread.deleteMany({ user: id }),
    AssistantMessage.deleteMany({ owner: id }),
  ]);
  const removed = await User.deleteOne({ _id: id });

  disconnectUser(id);
  await Promise.all([
    deleteListingImages(listings.flatMap((l) => l.images || [])),
    deleteIdCard(user.idCardImageUrl),
    deleteAvatar(user.avatar),
  ]);
  const { refreshSellerRating } = require('../controllers/ratingController');
  await Promise.all(ratedSellers.map((s) => refreshSellerRating(s).catch(() => {})));
  return removed.deletedCount === 1;
}

/**
 * A REJECTED sign-up must not block the email address or registration number forever: when someone
 * registers again with them, the old rejected account (which never had access) is removed first.
 * Returns how many were removed.
 */
async function freeRejectedAccounts({ email, regKey }) {
  const or = [];
  if (email) or.push({ email: String(email).toLowerCase() });
  if (regKey) or.push({ regKey });
  if (!or.length) return 0;
  const rejected = await User.find({ $or: or, verificationStatus: 'rejected', staffOf: null });
  let n = 0;
  for (const user of rejected) if (await deleteStudentCompletely(user)) n += 1;
  return n;
}

// ---------- removing admins ----------

/** Loads an admin with every field (incl. the password hash), so it can be put back if a step fails */
async function loadFullAdmin(adminOrId) {
  const Admin = require('../models/Admin');
  if (adminOrId && adminOrId._id && adminOrId.passwordHash) return adminOrId;
  return Admin.findById(adminOrId && adminOrId._id ? adminOrId._id : adminOrId).select('+passwordHash');
}

/** Puts a just-deleted admin back exactly as it was */
async function restoreAdmin(admin) {
  const Admin = require('../models/Admin');
  await Admin.collection.insertOne(admin.toObject({ virtuals: false, transform: false }));
}

/**
 * Step 1 of both ways of removing an admin: deletes the admin record, so it cannot log in or use any open
 * session. Never leaves the site without an active admin - also when two admins remove each other at once.
 * Returns false when the admin was already gone.
 */
async function deleteAdminRecord(admin) {
  const Admin = require('../models/Admin');
  const AppError = require('./AppError');
  const lastAdmin = () => new AppError('This is the last active admin, so it cannot be removed.', 409, { code: 'LAST_ADMIN' });
  if ((await Admin.countDocuments({ _id: { $ne: admin._id }, status: 'active' })) < 1) throw lastAdmin();
  const removed = await Admin.deleteOne({ _id: admin._id });
  if (removed.deletedCount !== 1) return false;
  if ((await Admin.countDocuments({ status: 'active' })) < 1) {
    await restoreAdmin(admin);
    throw lastAdmin();
  }
  return true;
}

/** The admin's private admin-to-admin chats (admins only - they go with the admin role) */
async function deleteAdminChats(adminId) {
  const AdminChat = require('../models/AdminChat');
  const AdminChatMessage = require('../models/AdminChatMessage');
  const { emitToAdmin } = require('./realtime');
  const chats = await AdminChat.find({ members: adminId }).select('members').lean();
  const chatIds = chats.map((c) => c._id);
  await AdminChatMessage.deleteMany({ chat: { $in: chatIds } });
  await AdminChat.deleteMany({ _id: { $in: chatIds } });
  chats.forEach((c) => c.members.filter((m) => String(m) !== String(adminId)).forEach((m) => emitToAdmin(String(m), 'adminchat:update', {})));
}

/**
 * Removing an admin's ROLE: they become a regular (verified) student and keep everything else.
 * Their marketplace account becomes their student account, so their items, chats, orders, ratings and
 * wallet stay; they log in with the same e-mail and password (open admin sessions end at once).
 * Their admin-to-admin chats are removed. The audit log keeps their history.
 * Returns { name, email, userId }, or null if the admin was not found.
 */
async function demoteAdminToStudent(adminOrId, { by = null } = {}) {
  const AppError = require('./AppError');
  const admin = await loadFullAdmin(adminOrId);
  if (!admin) return null;
  const staff = await User.findOne({ staffOf: admin._id });

  if (!(await deleteAdminRecord(admin))) return null;

  const now = new Date();
  const studentFields = {
    name: admin.name,
    email: admin.email,
    passwordHash: admin.passwordHash, // same password as before
    universityRegNumber: admin.universityRegNumber,
    idCardImageUrl: admin.idCardImageUrl, // their ID card stays on file (it is theirs)
    avatar: admin.avatar || null,
    emailVerifiedAt: admin.emailVerifiedAt || now,
    mustChangePassword: Boolean(admin.mustChangePassword),
    verificationStatus: 'verified', // an admin's ID was checked when they became an admin
    reviewedAt: now,
    reviewedBy: by,
    staffOf: null,
  };
  let user;
  try {
    if (staff) {
      staff.set(studentFields);
      if (staff.department === 'WeReUse admin') staff.department = '';
      user = await staff.save();
    } else {
      user = await User.create({ _id: admin._id, ...studentFields });
    }
  } catch (err) {
    await restoreAdmin(admin); // nothing changed for them
    if (err && err.code === 11000) {
      throw new AppError('A student account already uses this e-mail or registration number, so the admin cannot become a student.', 409, { code: 'DUPLICATE' });
    }
    throw err;
  }

  await deleteAdminChats(admin._id);
  disconnectUser(user._id); // their live connection was an admin one: reconnect as a student
  return { name: admin.name, email: admin.email, userId: String(user._id) };
}

/**
 * Removing an ADMIN completely: the admin account, its private files (ID card, profile photo), its
 * private admin-to-admin chats, and its marketplace ("staff") account with everything in it - removed
 * exactly like a student account. Audit-log entries stay (history), and the admin's open sessions stop
 * working at once (the login check no longer finds the account).
 * Refuses to remove the last ACTIVE admin. Returns the removed admin's { name, email }, or null if not found.
 */
async function removeAdminCompletely(adminOrId) {
  const LoginThrottle = require('../models/LoginThrottle');
  const admin = await loadFullAdmin(adminOrId);
  if (!admin) return null;

  if (!(await deleteAdminRecord(admin))) return null;

  // the marketplace account (listings, chats, wallet ... - also closes its live connections)
  const staff = await User.findOne({ staffOf: admin._id });
  if (staff) await deleteStudentCompletely(staff);
  await deleteAdminChats(admin._id);
  await Promise.all([
    deleteIdCard(admin.idCardImageUrl),
    deleteAvatar(admin.avatar),
    LoginThrottle.deleteMany({ email: admin.email }).catch(() => {}),
    AssistantMessage.deleteMany({ owner: admin._id }),
  ]);
  return { name: admin.name, email: admin.email };
}

module.exports = { deleteStudentCompletely, freeRejectedAccounts, removeAdminCompletely, demoteAdminToStudent };
