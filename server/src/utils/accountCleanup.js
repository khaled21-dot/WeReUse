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

module.exports = { deleteStudentCompletely, freeRejectedAccounts };
