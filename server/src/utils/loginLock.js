/**
 * Login lock per e-mail address:
 *   3 wrong passwords -> no logins for 30 minutes
 *   3 more            -> 3 hours
 *   3 more (and every 3 after that) -> 24 hours
 * While locked, even the right password is refused (so guessing cannot continue).
 * The count starts again after a successful login, a password reset, or 24 hours without a failed attempt.
 */
const LoginThrottle = require('../models/LoginThrottle');

const ATTEMPTS = 3;
const LOCKS_MINUTES = [30, 3 * 60, 24 * 60];
const QUIET_RESET_MS = 24 * 60 * 60 * 1000;

const lockMinutesFor = (stage) => LOCKS_MINUTES[Math.min(stage, LOCKS_MINUTES.length - 1)];

function humanize(ms) {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours} hour${hours === 1 ? '' : 's'}${rest ? ` ${rest} minute${rest === 1 ? '' : 's'}` : ''}`;
}
const durationText = (minutes) => (minutes >= 60 ? `${minutes / 60} hour${minutes === 60 ? '' : 's'}` : `${minutes} minutes`);

/** null when logging in is allowed; otherwise { until, retryAfterSeconds, message } */
async function lockFor(email, now = Date.now()) {
  const row = await LoginThrottle.findOne({ email }).lean();
  if (!row || !row.lockedUntil || row.lockedUntil.getTime() <= now) return null;
  const left = row.lockedUntil.getTime() - now;
  return {
    until: row.lockedUntil,
    retryAfterSeconds: Math.ceil(left / 1000),
    message: `Too many failed login attempts. Logging in to this account is paused - try again in ${humanize(left)}, or reset your password.`,
  };
}

/** Counts a wrong password. Returns { locked, until?, attemptsLeft, nextLockMinutes } */
async function recordFailure(email, now = new Date()) {
  // a long quiet time since the last failure: start from scratch
  await LoginThrottle.updateOne(
    { email, lastFailureAt: { $lt: new Date(now.getTime() - QUIET_RESET_MS) }, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
    { $set: { failures: 0, stage: 0, lockedUntil: null } }
  );
  const row = await LoginThrottle.findOneAndUpdate(
    { email },
    { $inc: { failures: 1 }, $set: { lastFailureAt: now } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  if (row.failures >= ATTEMPTS) {
    const minutes = lockMinutesFor(row.stage);
    const until = new Date(now.getTime() + minutes * 60 * 1000);
    // only one request turns these failures into a lock (the failures filter makes it atomic)
    await LoginThrottle.updateOne({ _id: row._id, failures: { $gte: ATTEMPTS } }, { $set: { failures: 0, lockedUntil: until }, $inc: { stage: 1 } });
    return { locked: true, until, minutes };
  }
  return { locked: false, attemptsLeft: ATTEMPTS - row.failures, nextLockMinutes: lockMinutesFor(row.stage) };
}

/** A successful login or a password reset: forget the failures and any lock */
async function clearFailures(email) {
  await LoginThrottle.deleteOne({ email });
}

module.exports = { lockFor, recordFailure, clearFailures, durationText, ATTEMPTS, LOCKS_MINUTES };
