'use strict';
/**
 * WeReUse AI Assistant's ID check: one decision from what was read on the card (decide.js), with a confidence
 * score (0-100) and a one-line summary for the admins.
 *
 * PURE (no database, no files), so it is easy to test. Decisions:
 *   approved | rejected | review (an admin decides)
 */

/** 0-100: how sure WeReUse AI Assistant is that this card belongs to the student */
function confidenceOf(checks) {
  const reg = { exact: 35, near: 20, none: 0 }[checks.regNumber] || 0;
  const name = Math.round((checks.nameScore || 0) * 25);
  const barcodeBonus = checks.barcode === 'match' ? 5 : checks.barcode === 'mismatch' ? -25 : 0;
  // the number and the name in full = 100%; a matching barcode can only make up for a small gap
  return Math.max(0, Math.min(100, Math.round(((reg + name + barcodeBonus) / 60) * 100)));
}

const HEADLINE = {
  approved: 'WeReUse AI Assistant approved the ID',
  rejected: 'WeReUse AI Assistant rejected the ID',
  review: 'WeReUse AI Assistant could not decide',
};

function describe(decision, checks, confidence) {
  const pct = (n) => (n == null ? 'unknown' : `${Math.round(n * 100)}%`);
  const barcodeText = { match: 'matches the printed ID', mismatch: 'does NOT match the printed ID', unread: 'read (printed ID not readable)', none: 'not read' };
  const card = `card: registration number ${checks.regNumber || 'none'}, name ${pct(checks.nameScore)}${checks.barcode ? `, barcode ${barcodeText[checks.barcode]}` : ''}`;
  return `${HEADLINE[decision] || 'WeReUse AI Assistant'} (${confidence}% confident) - ${card}.`;
}

/**
 * @param {object} p
 * @param {object} p.text  decide() outcome for the card text
 */
function combine({ text }) {
  const checks = text.checks || {};
  const confidence = confidenceOf(checks);
  const decision = ['approved', 'rejected'].includes(text.decision) ? text.decision : 'review';
  const code = decision === 'approved' ? 'ok' : text.code;
  const reason = decision === 'approved' ? '' : text.reason || '';
  return { decision, code, reason, confidence, summary: describe(decision, checks, confidence), checks };
}

module.exports = { combine, confidenceOf };
