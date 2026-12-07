const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * Failed logins per e-mail address (see utils/loginLock.js). Kept for ANY address that was tried - also ones
 * without an account - so the lock behaves the same either way and reveals nothing about who is registered.
 */
const loginThrottleSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    failures: { type: Number, default: 0 }, //   wrong passwords since the last lock (or reset)
    stage: { type: Number, default: 0 }, //      how many locks so far: 0 -> 30 min, 1 -> 3 h, 2+ -> 24 h
    lockedUntil: { type: Date, default: null },
    lastFailureAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// clean-up: rows nobody touched for 7 days are removed by MongoDB itself
loginThrottleSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

module.exports = mongoose.model('LoginThrottle', loginThrottleSchema);
