'use strict';
/**
 * Automatic ID-card verification.
 *
 *   register / resubmit  ->  enqueue(userId)  ->  one card at a time:
 *       read the photo -> decide() -> approve / reject the student, or leave "pending" for an admin
 *
 * It runs in the background, so signing up is never slowed down; the dashboard already refreshes
 * itself while a student is pending. A student is only ever changed while still "pending" and with
 * the same ID photo, so it can never overwrite an admin's decision or a newer upload.
 */
const User = require('../../models/User');
const Notification = require('../../models/Notification');
const AdminActionLog = require('../../models/AdminActionLog');
const env = require('../../config/env');
const { readStoredFile } = require('../fileStore');
const { readIdCard, readPlan, readBarcode } = require('./idReader');
const { combine } = require('./reuseAiIdCheck');
const { decide, checkFormat } = require('./decide');

const decideOptions = () => ({
  minNameScore: env.AUTO_VERIFY_MIN_NAME_SCORE,
  keywords: env.UNIVERSITY_KEYWORDS,
  regPattern: env.UNIVERSITY_REG_PATTERN,
  onUncertain: env.AUTO_VERIFY_ON_UNCERTAIN,
  requireUniversity: env.AUTO_VERIFY_REQUIRE_UNIVERSITY,
});

/**
 * Reads the card several ways (cleaned up, digits only, black and white, turned - see idReader.readPlan) and
 * judges ALL the text read so far after each pass: a number read in one pass and the name read in another
 * still count together. Stops as soon as the card text is a clear match.
 */
async function checkCard(buffer, student, options) {
  // the barcode once (it does not change between text passes), then the text passes
  const barcode = await readBarcode(buffer);
  const texts = [];
  let confidence = 0;
  let outcome = null;
  for (const step of readPlan(buffer)) {
    const reading = await readIdCard(buffer, step);
    texts.push(reading.text || '');
    if (!step.digitsOnly) confidence = Math.max(confidence, Number(reading.confidence) || 0);
    outcome = decide({ text: texts.join('\n'), confidence, barcode: barcode && barcode.text }, student, options);
    if (outcome.decision === 'approved') break;
  }
  return outcome;
}

const enabled = () => env.AUTO_VERIFY;

// ---------- the decision for one student ----------
async function processUser(userId) {
  // Claim it: only a pending student whose check is waiting. Two workers can never take the same one.
  const user = await User.findOneAndUpdate(
    { _id: userId, verificationStatus: 'pending', 'autoVerification.state': { $in: ['queued', null] } },
    { $set: { 'autoVerification.state': 'processing' } },
    { new: true }
  );
  if (!user) return null;

  const student = { name: user.name, regNumber: user.universityRegNumber };
  const options = decideOptions();
  const attemptsSoFar = (user.autoVerification && user.autoVerification.attempts) || 0;

  if (attemptsSoFar >= env.AUTO_VERIFY_MAX_ATTEMPTS) {
    // too many automatic tries: an admin decides
    return applyOutcome(
      user,
      { decision: 'review', code: 'too_many_attempts', reason: '', summary: `Auto-check skipped: this student already had ${attemptsSoFar} automatic checks.`, checks: {} },
      false
    );
  }

  const badFormat = checkFormat(student.regNumber, options); // an impossible number needs no photo
  if (badFormat) return applyOutcome(user, badFormat, true);

  const cardBuffer = await readStoredFile('id-cards', user.idCardImageUrl);
  if (!cardBuffer) throw Object.assign(new Error('ID card file not found'), { code: 'ENOENT' });
  const text = await checkCard(cardBuffer, student, options);
  return applyOutcome(user, combine({ text }), true);
}

async function applyOutcome(user, outcome, counted) {
  const now = new Date();
  const set = {
    'autoVerification.state': 'done',
    'autoVerification.decision': outcome.decision,
    'autoVerification.summary': String(outcome.summary || '').slice(0, 300),
    'autoVerification.processedAt': now,
    'autoVerification.checks.readable': outcome.checks.readable ?? null,
    'autoVerification.checks.regNumber': outcome.checks.regNumber ?? null,
    'autoVerification.checks.nameScore': outcome.checks.nameScore ?? null,
    'autoVerification.checks.university': outcome.checks.university ?? null,
    'autoVerification.checks.barcode': outcome.checks.barcode ?? null,
  };
  if (outcome.confidence != null) set.aiConfidence = outcome.confidence;
  if (outcome.decision === 'approved') {
    Object.assign(set, { verificationStatus: 'verified', rejectionReason: '', reviewedAt: now, reviewedBy: null });
  } else if (outcome.decision === 'rejected') {
    Object.assign(set, { verificationStatus: 'rejected', rejectionReason: outcome.reason.slice(0, 500), reviewedAt: now, reviewedBy: null });
  }

  // the filter keeps this safe: still pending, still the same photo
  const result = await User.updateOne(
    { _id: user._id, verificationStatus: 'pending', idCardImageUrl: user.idCardImageUrl },
    { $set: set, ...(counted ? { $inc: { 'autoVerification.attempts': 1 } } : {}) }
  );
  if (result.matchedCount === 0) return null; // an admin or a newer upload got there first

  if (outcome.decision !== 'review') {
    const approved = outcome.decision === 'approved';
    try {
      await Promise.all([
        AdminActionLog.create({
          automatic: true,
          actionType: approved ? 'auto_approve_user' : 'auto_reject_user',
          targetType: 'user',
          targetId: user._id,
          details: (approved ? outcome.summary : outcome.reason).slice(0, 500),
        }),
        Notification.create({
          userId: user._id,
          type: 'verification_status',
          relatedId: user._id,
          message: approved
            ? 'Your student verification was approved automatically by ReUse AI. You now have full access to WeReUse.'
            : `Your student verification could not be approved: ${outcome.reason}`.slice(0, 300),
        }),
      ]);
    } catch (err) {
      console.error('Could not write audit log / notification:', err.message); // the decision itself is already saved
    }
  }
  return outcome.decision;
}

/** The check could not run (no OCR package, unreadable file, ...): leave the student to an admin. */
async function markFailed(userId, err) {
  const why = err.appCode === 'OCR_NOT_INSTALLED' ? 'the OCR package is not installed' : String(err.message || 'unknown error').slice(0, 120);
  await User.updateOne(
    { _id: userId, verificationStatus: 'pending', 'autoVerification.state': 'processing' },
    {
      $set: {
        'autoVerification.state': 'failed',
        'autoVerification.decision': 'review',
        'autoVerification.summary': `Auto-check could not run (${why}). An admin needs to review this ID card.`,
        'autoVerification.processedAt': new Date(),
      },
    }
  );
}

// ---------- a simple one-at-a-time queue ----------
const waiting = [];
const inQueue = new Set();
let draining = null;

async function drain() {
  while (waiting.length) {
    const id = waiting.shift();
    try {
      await processUser(id);
    } catch (err) {
      console.error(`Automatic ID check failed for ${id}: ${err.message}`);
      await markFailed(id, err).catch(() => {});
    } finally {
      inQueue.delete(id);
    }
  }
}

function kick() {
  if (draining) return;
  draining = drain().finally(() => {
    draining = null;
    if (waiting.length) kick();
  });
}

/** Adds a student to the queue. Does nothing when automatic verification is off. */
function enqueue(userId) {
  if (!enabled()) return;
  const id = String(userId);
  if (inQueue.has(id)) return;
  inQueue.add(id);
  waiting.push(id);
  kick();
}

/** Resolves when nothing is waiting or running (used by tests). */
async function whenIdle() {
  while (draining) await draining;
}

/**
 * At start-up: pick up pending students that were never checked (sign-ups made while the server was
 * off, accounts from before this feature, or a crash in the middle of a check).
 */
async function resumePending() {
  if (!enabled()) return 0;
  await User.updateMany(
    { verificationStatus: 'pending', 'autoVerification.state': { $in: ['processing', 'awaiting_face'] } },
    { $set: { 'autoVerification.state': 'queued' } }
  );
  // students the old face check asked to try again: check their card now
  await User.updateMany(
    { verificationStatus: 'pending', 'autoVerification.decision': 'retry_face' },
    { $set: { 'autoVerification.state': 'queued', 'autoVerification.decision': null } }
  );
  const users = await User.find({
    verificationStatus: 'pending',
    idCardImageUrl: { $ne: null },
    'autoVerification.state': { $in: ['queued', null] },
  })
    .sort({ verificationSubmittedAt: 1 })
    .limit(500)
    .select('_id')
    .lean();
  users.forEach((u) => enqueue(u._id));
  return users.length;
}

module.exports = { enabled, enqueue, whenIdle, resumePending, processUser };