/**
 * Removing a student account completely: their items (and photos), chats, notifications, ratings,
 * reports, complaints, wallet history, chat keys, support chat and private files (ID card, profile photo).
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

/**
 * Removing an ADMIN completely: the admin account, its private files (ID card, profile photo), its
 * private admin-to-admin chats, and its marketplace ("staff") account with everything in it - removed
 * exactly like a student account. Audit-log entries stay (history), and the admin's open sessions stop
 * working at once (the login check no longer finds the account).
 * Refuses to remove the last ACTIVE admin. Returns the removed admin's { name, email }, or null if not found.
 */
async function removeAdminCompletely(adminOrId) {
  const Admin = require('../models/Admin');
  const AdminChat = require('../models/AdminChat');
  const AdminChatMessage = require('../models/AdminChatMessage');
  const LoginThrottle = require('../models/LoginThrottle');
  const AppError = require('./AppError');
  const { emitToAdmin } = require('./realtime');

  const admin = adminOrId && adminOrId._id ? adminOrId : await Admin.findById(adminOrId).select('+passwordHash');
  if (!admin) return null;
  const id = admin._id;

  const othersActive = await Admin.countDocuments({ _id: { $ne: id }, status: 'active' });
  if (othersActive < 1) throw new AppError('This is the last active admin, so it cannot be removed.', 409, { code: 'LAST_ADMIN' });

  // 1) the admin itself: from here on it cannot log in or use any open session
  const removed = await Admin.deleteOne({ _id: id });
  if (removed.deletedCount !== 1) return null;
  // two admins removing each other at the same moment must not leave the site without any admin
  if ((await Admin.countDocuments({ status: 'active' })) < 1) {
    await Admin.collection.insertOne(admin.toObject({ virtuals: false, transform: false }));
    throw new AppError('This is the last active admin, so it cannot be removed.', 409, { code: 'LAST_ADMIN' });
  }

  // 2) the marketplace account (listings, chats, wallet ... - also closes its live connections)
  const staff = await User.findOne({ staffOf: id });
  if (staff) await deleteStudentCompletely(staff);

  // 3) private admin chats; the other admins' badges are refreshed
  const chats = await AdminChat.find({ members: id }).select('members').lean();
  const chatIds = chats.map((c) => c._id);
  await AdminChatMessage.deleteMany({ chat: { $in: chatIds } });
  await AdminChat.deleteMany({ _id: { $in: chatIds } });
  chats.forEach((c) => c.members.filter((m) => String(m) !== String(id)).forEach((m) => emitToAdmin(String(m), 'adminchat:update', {})));

  // 4) private files and leftovers
  await Promise.all([
    deleteIdCard(admin.idCardImageUrl),
    deleteAvatar(admin.avatar),
    LoginThrottle.deleteMany({ email: admin.email }).catch(() => {}),
  ]);
  return { name: admin.name, email: admin.email };
}

module.exports = { deleteStudentCompletely, freeRejectedAccounts, removeAdminCompletely };
