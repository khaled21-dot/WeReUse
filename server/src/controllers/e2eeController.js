/**
 * End-to-end encrypted chat: key directory.
 *
 * Every student has an ECDH P-256 key pair made IN THE BROWSER. The public half is published here so the
 * other side can encrypt to it. The private half is only stored "wrapped": encrypted in the browser with
 * a key derived from the student's password (PBKDF2-SHA256 -> AES-GCM). The server cannot unwrap it,
 * so it cannot read any chat message (see models/ChatKey, models/Message.encrypted).
 */
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const ChatKey = require('../models/ChatKey');
const User = require('../models/User');
const Admin = require('../models/Admin');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parse, createChatKeySchema, publicKeysQuerySchema } = require('../utils/validators');

const MAX_KEYS = 20;

const presentOwnKey = (k) => ({
  keyId: k.keyId,
  publicKey: k.publicKey,
  wrapped: { ct: k.wrapped.ct, iv: k.wrapped.iv, salt: k.wrapped.salt, iterations: k.wrapped.iterations },
  active: k.active,
  locked: k.locked,
  createdAt: k.createdAt,
});
const presentPublicKey = (k) => ({ keyId: k.keyId, userId: String(k.user), publicKey: k.publicKey, active: k.active && !k.locked });

/** The key other people should encrypt new messages to (null if the student has not set up secure chat yet). */
async function activeKeyOf(userId) {
  const key = await ChatKey.findOne({ user: userId, active: true, locked: false }).sort({ createdAt: -1 }).lean();
  return key ? { keyId: key.keyId, publicKey: key.publicKey } : null;
}

/** GET /api/e2ee/keys - my key pairs (public + wrapped private), newest first */
exports.myKeys = asyncHandler(async (req, res) => {
  const keys = await ChatKey.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ success: true, data: { keys: keys.map(presentOwnKey) } });
});

/**
 * POST /api/e2ee/keys   { password, keyId, publicKey, wrapped }
 * Publishes a new key pair (made in the browser). The password is checked so that a stolen session cookie
 * alone can never swap in a key and have other students encrypt their messages to it.
 */
exports.createKey = asyncHandler(async (req, res) => {
  const { password, keyId, publicKey, wrapped } = parse(createChatKeySchema, req.body);

  const login = req.account || req.user; // an admin proves THEIR password for their marketplace account
  const Model = login.role === 'admin' ? Admin : User;
  const withHash = await Model.findById(login._id).select('+passwordHash');
  if (!withHash || !(await bcrypt.compare(password, withHash.passwordHash))) {
    const message = 'Your password is not correct.';
    throw new AppError(message, 400, { code: 'WRONG_PASSWORD', errors: { password: message } });
  }

  if ((await ChatKey.countDocuments({ user: req.user._id })) >= MAX_KEYS) {
    throw new AppError('Too many chat keys on this account. Please contact an admin.', 409, { code: 'TOO_MANY_KEYS' });
  }

  await ChatKey.updateMany({ user: req.user._id, active: true }, { $set: { active: false } });
  let key;
  try {
    key = await ChatKey.create({ user: req.user._id, keyId, publicKey, wrapped, active: true });
  } catch (err) {
    if (err.code === 11000) throw new AppError('This key already exists.', 409, { code: 'DUPLICATE_KEY' });
    throw err;
  }
  res.status(201).json({ success: true, message: 'Secure chat is set up on this account.', data: { key: presentOwnKey(key) } });
});

/** GET /api/e2ee/public-keys?ids=a,b - public keys by id (to read older messages) */
exports.publicKeys = asyncHandler(async (req, res) => {
  const { ids } = parse(publicKeysQuerySchema, req.query);
  const keys = await ChatKey.find({ keyId: { $in: ids } }).lean();
  res.json({ success: true, data: { keys: keys.map(presentPublicKey) } });
});

/** GET /api/e2ee/users/:id/key - the key to encrypt new messages to this student */
exports.userKey = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Student not found.', 404);
  const key = await activeKeyOf(req.params.id);
  if (!key) throw new AppError('This student has not set up secure chat yet.', 404, { code: 'NO_CHAT_KEY' });
  res.json({ success: true, data: { key: { ...key, userId: req.params.id } } });
});

/**
 * After a password change (profile): store the keys re-wrapped with the NEW password. Keys the browser
 * could not re-wrap can never be unlocked again, so they are retired.
 */
async function rewrapKeys(userId, chatKeys = []) {
  if (!userId) return;
  await Promise.all(
    chatKeys.map((k) => ChatKey.updateOne({ user: userId, keyId: k.keyId, locked: false }, { $set: { wrapped: k.wrapped } }))
  );
  await ChatKey.updateMany(
    { user: userId, locked: false, keyId: { $nin: chatKeys.map((k) => k.keyId) } },
    { $set: { locked: true, active: false } }
  );
}

exports.activeKeyOf = activeKeyOf;
exports.rewrapKeys = rewrapKeys;
