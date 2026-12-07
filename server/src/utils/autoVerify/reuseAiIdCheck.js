'use strict';
/**
 * ReUse AI's ID check: one decision from what was read on the card (decide.js), with a confidence
 * score (0-100) and a one-line summary for the admins.
 *
 * PURE (no database, no files), so it is easy to test. Decisions:
 *   approved | rejected | review (an admin decides)
 */

/** 0-100: how sure ReUse AI is that this card belongs to the student */
function confidenceOf(checks) {
  const reg = { exact: 35, near: 20, none: 0 }[checks.regNumber] || 0;
  const name = Math.round((checks.nameScore || 0) * 25);
  const uni = checks.university ? 5 : 0;
  const barcodeBonus = checks.barcode === 'match' ? 5 : checks.barcode === 'mismatch' ? -25 : 0;
  return Math.max(0, Math.min(100, Math.round(((reg + name + uni + barcodeBonus) / 65) * 100)));
}

const HEADLINE = {
  approved: 'ReUse AI approved the ID',
  rejected: 'ReUse AI rejected the ID',
  review: 'ReUse AI could not decide',
};

function describe(decision, checks, confidence) {
  const pct = (n) => (n == null ? 'unknown' : `${Math.round(n * 100)}%`);
  const barcodeText = { match: 'matches the printed ID', mismatch: 'does NOT match the printed ID', unread: 'read (printed ID not readable)', none: 'not read' };
  const card = `card: registration number ${checks.regNumber || 'none'}, name ${pct(checks.nameScore)}${
    checks.university == null ? '' : `, university ${checks.university ? 'found' : 'not found'}`
  }${checks.barcode ? `, barcode ${barcodeText[checks.barcode]}` : ''}`;
  return `${HEADLINE[decision] || 'ReUse AI'} (${confidence}% confident) - ${card}.`;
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
