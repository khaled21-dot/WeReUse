'use strict';
/**
 * The complaint box (students -> admins) and the admin tools for the demo wallets.
 */
const mongoose = require('mongoose');
const Complaint = require('../models/Complaint');
const Order = require('../models/Order');
const User = require('../models/User');
const WalletTransaction = require('../models/WalletTransaction');
const AdminActionLog = require('../models/AdminActionLog');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { emitToUser } = require('../utils/realtime');
const { formatTaka } = require('../utils/chatRules');
const { COMPLAINT_STATUSES } = require('../utils/supportConstants');
const { MAX_WALLET_BALANCE } = require('../utils/paymentConstants');
const {
  parse,
  createComplaintSchema,
  complaintListSchema,
  complaintUpdateSchema,
  walletAdjustSchema,
  adminWalletListSchema,
} = require('../utils/validators');
const { presentTransaction } = require('./orderController');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const STATUS_WORDS = { open: 'open', in_review: 'being reviewed', resolved: 'resolved', dismissed: 'closed without action' };

async function notify(userId, type, relatedId, message) {
  try {
    await Notification.create({ userId, type, relatedId, message: String(message).slice(0, 300) });
    emitToUser(userId, 'notification:new', {});
  } catch (err) {
    console.error('Could not create the notification:', err.message);
  }
}

const presentOrderSummary = (o) =>
  o && o._id
    ? {
        id: String(o._id),
        amount: o.amount,
        title: (o.listingSnapshot && o.listingSnapshot.title) || '',
        buyer: o.buyer && o.buyer.name ? { id: String(o.buyer._id), name: o.buyer.name } : null,
        seller: o.seller && o.seller.name ? { id: String(o.seller._id), name: o.seller.name } : null,
        createdAt: o.createdAt,
      }
    : null;

function presentComplaint(c, { forAdmin = false } = {}) {
  const user = c.user && c.user._id ? c.user : null;
  return {
    id: String(c._id),
    category: c.category,
    subject: c.subject,
    description: c.description,
    status: c.status,
    adminResponse: c.adminResponse || '',
    handledAt: c.handledAt || null,
    order: presentOrderSummary(c.order),
    ...(forAdmin
      ? {
          user: user
            ? { id: String(user._id), name: user.name, email: user.email, universityRegNumber: user.universityRegNumber, status: user.status }
            : null,
        }
      : {}),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

const withOrder = (query) =>
  query.populate({ path: 'order', select: 'amount listingSnapshot buyer seller createdAt', populate: [{ path: 'buyer', select: 'name' }, { path: 'seller', select: 'name' }] });

// ---------- students ----------

/** POST /api/complaints   { category, subject, description, orderId? } */
exports.createComplaint = asyncHandler(async (req, res) => {
  const { category, subject, description, orderId } = parse(createComplaintSchema, req.body);

  if (orderId) {
    // only a purchase the student took part in (as buyer or seller)
    const order = await Order.exists({ _id: orderId, $or: [{ buyer: req.user._id }, { seller: req.user._id }] });
    if (!order) {
      const message = 'Choose one of your own purchases or sales.';
      throw new AppError(message, 400, { code: 'VALIDATION_ERROR', errors: { orderId: message } });
    }
  }

  const created = await Complaint.create({ user: req.user._id, category, subject, description, order: orderId || null });
  const complaint = await withOrder(Complaint.findById(created._id)).lean();
  res.status(201).json({
    success: true,
    message: 'Your complaint was sent to the admins. You will get a notification when they respond.',
    data: { complaint: presentComplaint(complaint) },
  });
});

/** GET /api/complaints/mine */
exports.myComplaints = asyncHandler(async (req, res) => {
  const complaints = await withOrder(Complaint.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(100)).lean();
  res.json({ success: true, data: { complaints: complaints.map((c) => presentComplaint(c)) } });
});

// ---------- admins: complaints ----------

/** GET /api/admin/complaints?status=&page=&limit= */
exports.adminListComplaints = asyncHandler(async (req, res) => {
  const { status, page, limit } = parse(complaintListSchema, req.query);
  const filter = status === 'all' ? {} : { status };

  const [total, complaints, grouped] = await Promise.all([
    Complaint.countDocuments(filter),
    withOrder(
      Complaint.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('user', 'name email universityRegNumber status')
    ).lean(),
    Complaint.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);

  const counts = Object.fromEntries(COMPLAINT_STATUSES.map((s) => [s, 0]));
  grouped.forEach((g) => {
    counts[g._id] = g.n;
  });
  counts.all = Object.values(counts).reduce((a, b) => a + b, 0);

  res.json({
    success: true,
    data: {
      complaints: complaints.map((c) => presentComplaint(c, { forAdmin: true })),
      counts,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    },
  });
});

/** PATCH /api/admin/complaints/:id   { status, adminResponse? } */
exports.adminUpdateComplaint = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Complaint not found.', 404);
  const { status, adminResponse } = parse(complaintUpdateSchema, req.body);

  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) throw new AppError('Complaint not found.', 404);

  complaint.status = status;
  if (adminResponse) complaint.adminResponse = adminResponse;
  complaint.handledBy = req.user._id;
  complaint.handledAt = new Date();
  await complaint.save();

  await AdminActionLog.create({
    adminId: req.user._id,
    actionType: 'resolve_complaint',
    targetType: 'complaint',
    targetId: complaint._id,
    details: `Status: ${status}${adminResponse ? ` - ${adminResponse}` : ''}`.slice(0, 500),
  });
  await notify(
    complaint.user,
    'complaint_update',
    complaint._id,
    `Your complaint "${complaint.subject}" is now ${STATUS_WORDS[status]}.${adminResponse ? ` Admin: ${adminResponse}` : ''}`
  );

  const full = await withOrder(Complaint.findById(complaint._id).populate('user', 'name email universityRegNumber status')).lean();
  res.json({ success: true, message: 'Complaint updated.', data: { complaint: presentComplaint(full, { forAdmin: true }) } });
});

// ---------- admins: demo wallets ----------

const presentWalletOwner = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  universityRegNumber: u.universityRegNumber,
  department: u.department || '',
  verificationStatus: u.verificationStatus,
  status: u.status,
  suspendedUntil: u.suspendedUntil || null,
  moderationReason: u.moderationReason || '',
  avatar: u.avatar || null,
  walletBalance: u.walletBalance || 0,
  rating: u.rating || 0,
  ratingCount: u.ratingCount || 0,
});

/** GET /api/admin/wallets?search=&page=&limit=   - students and their demo balances */
exports.adminListWallets = asyncHandler(async (req, res) => {
  const { search, page, limit } = parse(adminWalletListSchema, req.query);
  const filter = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { universityRegNumber: rx }];
  }

  const [total, users, totals] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select('name email universityRegNumber department verificationStatus status suspendedUntil moderationReason avatar walletBalance rating ratingCount')
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.aggregate([{ $group: { _id: null, sum: { $sum: { $ifNull: ['$walletBalance', 0] } } } }]),
  ]);

  res.json({
    success: true,
    data: {
      users: users.map(presentWalletOwner),
      totalBalance: (totals[0] && totals[0].sum) || 0,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    },
  });
});

/** GET /api/admin/wallets/:id/transactions */
exports.adminWalletTransactions = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Student not found.', 404);
  const user = await User.findById(req.params.id).select('name walletBalance').lean();
  if (!user) throw new AppError('Student not found.', 404);
  const transactions = await WalletTransaction.find({ user: user._id }).sort({ createdAt: -1, _id: -1 }).limit(100).lean();
  res.json({ success: true, data: { balance: user.walletBalance || 0, transactions: transactions.map(presentTransaction) } });
});

/** POST /api/admin/wallets/:id/adjust   { type: "credit" | "debit", amount, note? } */
exports.adminAdjustWallet = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Student not found.', 404);
  const { type, amount, note } = parse(walletAdjustSchema, req.body);
  const exists = await User.exists({ _id: req.params.id });
  if (!exists) throw new AppError('Student not found.', 404);

  const delta = type === 'credit' ? amount : -amount;
  // Atomic and guarded: a removal can never take the balance below zero, a top-up never above the cap
  const guard = type === 'credit' ? { $not: { $gt: MAX_WALLET_BALANCE - amount } } : { $gte: amount };
  const updated = await User.findOneAndUpdate(
    { _id: req.params.id, walletBalance: guard },
    { $inc: { walletBalance: delta } },
    { new: true, projection: { walletBalance: 1, name: 1 } }
  );
  if (!updated) {
    throw new AppError(
      type === 'debit' ? 'The student does not have that much demo balance.' : 'That would take the balance over the demo limit.',
      409,
      { code: type === 'debit' ? 'INSUFFICIENT_BALANCE' : 'BALANCE_LIMIT' }
    );
  }

  const tx = await WalletTransaction.create({
    user: updated._id,
    type: type === 'credit' ? 'admin_credit' : 'admin_debit',
    amount: delta,
    balanceAfter: updated.walletBalance,
    admin: req.user._id,
    note,
  });
  await AdminActionLog.create({
    adminId: req.user._id,
    actionType: type === 'credit' ? 'wallet_credit' : 'wallet_debit',
    targetType: 'user',
    targetId: updated._id,
    details: `${type === 'credit' ? '+' : '-'}${amount}${note ? ` - ${note}` : ''}`.slice(0, 500),
  });

  emitToUser(updated._id, 'wallet:update', { balance: updated.walletBalance });
  await notify(
    updated._id,
    'wallet',
    tx._id,
    type === 'credit'
      ? `An admin added ${formatTaka(amount)} demo balance to your wallet.${note ? ` Note: ${note}` : ''}`
      : `An admin removed ${formatTaka(amount)} demo balance from your wallet.${note ? ` Note: ${note}` : ''}`
  );

  res.json({
    success: true,
    message: type === 'credit' ? `Added ${formatTaka(amount)} to ${updated.name}'s wallet.` : `Removed ${formatTaka(amount)} from ${updated.name}'s wallet.`,
    data: { balance: updated.walletBalance, transaction: presentTransaction(tx) },
  });
});
