/**
 * Admins take part in the marketplace (sell, exchange, donate, buy, chat) through a linked "staff"
 * account in `users`. Every listing, conversation, order and wallet keeps pointing at a User, so all
 * the marketplace rules work unchanged; the admin never logs in to it directly (random password,
 * internal e-mail address).
 */
const crypto = require('crypto');
const User = require('../models/User');
const WalletTransaction = require('../models/WalletTransaction');
const { DEMO_STARTING_BALANCE } = require('../config/env');

const staffEmail = (adminId) => `staff-${adminId}@admin.wereuse.local`;

async function createFor(admin) {
  const passwordHash = await User.hashPassword(crypto.randomBytes(32).toString('hex'));
  const user = await User.create({
    name: admin.name,
    email: staffEmail(admin._id),
    passwordHash,
    department: 'WeReUse admin',
    universityRegNumber: `STAFF${admin._id}`,
    staffOf: admin._id,
    verificationStatus: 'verified',
    reviewedAt: new Date(),
    emailVerifiedAt: new Date(),
    avatar: admin.avatar || null,
    walletBalance: DEMO_STARTING_BALANCE,
  });
  if (DEMO_STARTING_BALANCE > 0) {
    await WalletTransaction.create({
      user: user._id,
      type: 'welcome',
      amount: DEMO_STARTING_BALANCE,
      balanceAfter: DEMO_STARTING_BALANCE,
      note: 'Welcome demo balance',
    }).catch((err) => console.error('Could not record the welcome balance:', err.message));
  }
  return user;
}

/**
 * The admin's marketplace account (created the first time it is needed). Keeps its name and photo in
 * step with the admin profile. With { create: false } it returns null when none exists yet.
 */
async function staffAccountFor(admin, { create = true } = {}) {
  let user = await User.findOne({ staffOf: admin._id });
  if (!user && create) {
    try {
      user = await createFor(admin);
    } catch (err) {
      if (err.code !== 11000) throw err;
      user = await User.findOne({ staffOf: admin._id }); // two requests created it at the same moment
    }
  }
  if (user && (user.name !== admin.name || (user.avatar || null) !== (admin.avatar || null))) {
    await User.updateOne({ _id: user._id }, { $set: { name: admin.name, avatar: admin.avatar || null } });
    user.name = admin.name;
    user.avatar = admin.avatar || null;
  }
  return user;
}

/** The id that an account uses in the marketplace: a student's own id, or the admin's staff account id. */
async function marketplaceIdFor(account, options) {
  if (account.role !== 'admin') return account._id;
  const staff = await staffAccountFor(account, options);
  return staff ? staff._id : null;
}

module.exports = { staffAccountFor, marketplaceIdFor, staffEmail };
