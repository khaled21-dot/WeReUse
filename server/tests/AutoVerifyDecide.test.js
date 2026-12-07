/**
 * Unit tests for the automatic ID-card decision (no database needed).
 * Run:  node --test tests/autoVerifyDecide.test.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { decide, matchRegNumber, nameScore, levenshtein } = require('../src/utils/autoVerify/decide');

const student = { name: 'Khaled Mahmud Nahid', regNumber: '241-35-032' };
const card = (over = {}) => ({
  text: [
    'DAFFODIL INTERNATIONAL UNIVERSITY',
    'Student ID Card',
    'Name: KHALED MAHMUD NAHID',
    'ID: 241-35-032',
    'Department: Software Engineering',
    'Valid till: Dec 2028',
  ].join('\n'),
  confidence: 82,
  ...over,
});
const withText = (text, confidence = 80) => ({ text, confidence });

describe('approving', () => {
  it('approves when the number and the name are on the card', () => {
    const r = decide(card(), student);
    assert.equal(r.decision, 'approved');
    assert.equal(r.code, 'ok');
    assert.equal(r.reason, '');
    assert.equal(r.checks.regNumber, 'exact');
    assert.equal(r.checks.nameScore, 1);
  });

  it('accepts the number in any spelling (24135032, 241/35/032)', () => {
    assert.equal(decide(card(), { ...student, regNumber: '24135032' }).decision, 'approved');
    assert.equal(decide(card(), { ...student, regNumber: '241/35/032' }).decision, 'approved');
  });

  it('forgives look-alike characters the reader often confuses (O/0, l/1)', () => {
    const noisy = card({ text: card().text.replace('241-35-032', '24l-35-O32') });
    assert.equal(decide(noisy, student).decision, 'approved');
  });

  it('forgives small typos in the name (K → K, d → o)', () => {
    const noisy = card({ text: card().text.replace('KHALED MAHMUD NAHID', 'KHALEO MAHMUO NAHIO') });
    assert.equal(decide(noisy, student).decision, 'approved');
  });

  it('does not care about the order of the name words or extra words on the card', () => {
    const t = card({ text: card().text.replace('KHALED MAHMUD NAHID', 'MD. NAHID, KHALED MAHMUD') });
    assert.equal(decide(t, student).decision, 'approved');
  });
});

describe('rejecting on clear evidence', () => {
  it('rejects a card that has another person\'s name with the typed number', () => {
    const other = card({ text: card().text.replace('KHALED MAHMUD NAHID', 'RAHIM UDDIN SARKER') });
    const r = decide(other, student);
    assert.equal(r.decision, 'rejected');
    assert.equal(r.code, 'name_mismatch');
    assert.ok(!/rahim|sarker/i.test(r.reason), 'must not repeat what was read from the card');
  });

  it('rejects when neither the number nor the name is on the card', () => {
    const r = decide(withText('Library membership card\nMember: RAHIM UDDIN\nNo: 998877\nValid for one year only'), student);
    assert.equal(r.decision, 'rejected');
    assert.equal(r.code, 'reg_and_name_missing');
    assert.ok(r.reason.includes('241-35-032'));
  });

  it('rejects an impossible registration number without needing the photo', () => {
    const r = decide(card(), { ...student, regNumber: 'ABC-123' }, { regPattern: /^\d{8,9}$/ });
    assert.equal(r.decision, 'rejected');
    assert.equal(r.code, 'bad_format');
    assert.equal(decide(card(), student, { regPattern: /^\d{8,9}$/ }).decision, 'approved');
  });
});

describe('not sure -> an admin decides (default)', () => {
  it('an unreadable photo', () => {
    assert.equal(decide(withText('x'), student).code, 'unreadable');
    assert.equal(decide(withText('x'), student).decision, 'review');
    assert.equal(decide(card({ confidence: 20 }), student).code, 'unreadable');
  });

  it('the number is one digit off', () => {
    const r = decide(card({ text: card().text.replace('241-35-032', '241-35-033') }), student);
    assert.equal(r.decision, 'review');
    assert.equal(r.code, 'reg_unsure');
    assert.equal(r.checks.regNumber, 'near');
  });

  it('the number is missing but the name is there', () => {
    const r = decide(card({ text: card().text.replace('ID: 241-35-032', 'ID: ') }), student);
    assert.equal(r.decision, 'review');
    assert.equal(r.code, 'reg_not_found');
  });

  it('only some words of the name are found', () => {
    const r = decide(card({ text: card().text.replace('KHALED MAHMUD NAHID', 'KHALED') }), student); // 1 of 3 words = 0.33 -> clear mismatch
    assert.equal(r.code, 'name_mismatch');
    const partial = decide(card({ text: card().text.replace('KHALED MAHMUD NAHID', 'KHALED MAHMUD') }), student); // 2 of 3 = 0.67
    assert.equal(partial.decision, 'review');
    assert.equal(partial.code, 'name_unsure');
  });

  it('a name that cannot be checked (not written in English letters)', () => {
    const r = decide(card(), { name: 'খালেদ মাহমুদ', regNumber: '241-35-032' });
    assert.equal(r.decision, 'review');
    assert.equal(r.checks.nameScore, null);
  });
});

describe('settings', () => {
  it('onUncertain: "reject" turns "not sure" into a rejection with advice', () => {
    const r = decide(withText('x'), student, { onUncertain: 'reject' });
    assert.equal(r.decision, 'rejected');
    assert.match(r.reason, /clear, well-lit/);
    const missing = decide(card({ text: card().text.replace('ID: 241-35-032', 'ID: ') }), student, { onUncertain: 'reject' });
    assert.equal(missing.decision, 'rejected');
    assert.ok(missing.reason.includes('241-35-032'));
  });

  it('university keywords: checked, but only required when requireUniversity is on', () => {
    assert.equal(decide(card(), student, { keywords: ['daffodil'] }).decision, 'approved');
    const noName = card({ text: card().text.replace('DAFFODIL INTERNATIONAL UNIVERSITY', 'SOME OTHER SCHOOL') });

    // default: OCR often cannot read the stylised logo, so a missing name alone does not block approval
    const relaxed = decide(noName, student, { keywords: ['daffodil'] });
    assert.equal(relaxed.decision, 'approved');
    assert.equal(relaxed.checks.university, false);

    // strict mode (AUTO_VERIFY_REQUIRE_UNIVERSITY=true): an admin has to look at it
    const r = decide(noName, student, { keywords: ['daffodil'], requireUniversity: true });
    assert.equal(r.decision, 'review');
    assert.equal(r.code, 'university_missing');
  });

  it('a stricter or looser name threshold', () => {
    const two = card({ text: card().text.replace('KHALED MAHMUD NAHID', 'KHALED MAHMUD') });
    assert.equal(decide(two, student).decision, 'review');
    assert.equal(decide(two, student, { minNameScore: 0.6 }).decision, 'approved');
  });
});

describe('helpers', () => {
  it('matchRegNumber', () => {
    assert.equal(matchRegNumber('ID 241 35 032', '24135032'), 'exact');
    assert.equal(matchRegNumber('ID 241 35 033', '24135032'), 'near');
    assert.equal(matchRegNumber('ID 999 99 999', '24135032'), 'none');
    assert.equal(matchRegNumber('anything', ''), 'none');
  });
  it('nameScore', () => {
    assert.equal(nameScore('NAHID KHALED MAHMUD', 'Khaled Mahmud Nahid'), 1);
    assert.equal(nameScore('nothing here', 'Khaled Mahmud Nahid'), 0);
    assert.equal(nameScore('x', '১২৩'), null);
  });
  it('levenshtein', () => {
    assert.equal(levenshtein('kitten', 'sitting'), 3);
    assert.equal(levenshtein('same', 'same'), 0);
  });
});

describe('the barcode', () => {
  const { matchBarcode } = require('../src/utils/autoVerify/decide');
  const card = (name, reg, id) => ({
    text: `DAFFODIL INTERNATIONAL UNIVERSITY\nName: ${name}\nID : ${id}\nReg. No : ${reg}\nDepartment: Software Engineering`,
    confidence: 85,
  });

  it('is compared with the student ID printed on the card (one misread digit allowed)', () => {
    assert.equal(matchBarcode('0242410005341032', 'ID : 0242410005341032'), 'match');
    assert.equal(matchBarcode('0242410005341032', 'ID : O24241OOO534IO32'), 'match'); // O/I read instead of 0/1
    assert.equal(matchBarcode('0242410005341032', 'ID : 0242410005841032'), 'match');
  });
  it('a different printed ID (an edited card?) is a mismatch; an unreadable one cannot be compared', () => {
    assert.equal(matchBarcode('0242410005341032', 'ID : 0242410005341500'), 'mismatch');
    assert.equal(matchBarcode('0242410005341032', 'Reg. No : 241-35-032'), 'unread');
    assert.equal(matchBarcode('', 'ID : 0242410005341032'), 'none');
    assert.equal(matchBarcode(null, 'anything'), 'none');
  });
  it('a consistent card is approved and the summary says the barcode matches the printed ID', () => {
    const out = decide(
      { ...card('KHALED MAHMUD NAHID', '241-35-032', '0242410005341032'), barcode: '0242410005341032' },
      { name: 'Khaled Mahmud Nahid', regNumber: '241-35-032' }
    );
    assert.equal(out.checks.barcode, 'match');
    assert.equal(out.decision, 'approved');
    assert.match(out.summary, /barcode: matches the ID printed on the card/);
  });
  it('a card whose printed ID disagrees with its barcode is never approved automatically', () => {
    const out = decide(
      { ...card('KHALED MAHMUD NAHID', '241-35-032', '0242410005341500'), barcode: '0242410005341032' },
      { name: 'Khaled Mahmud Nahid', regNumber: '241-35-032' }
    );
    assert.equal(out.checks.barcode, 'mismatch');
    assert.notEqual(out.decision, 'approved');
  });
  it('on cards whose barcode holds the registration number itself, it also confirms the typed number', () => {
    const out = decide(
      { text: 'DAFFODIL INTERNATIONAL UNIVERSITY\nA S M ASADULLAH SANTO\nIssue On: 2024-01-15', confidence: 85, barcode: '241-35-500' },
      { name: 'A. S. M. Asadullah Santo', regNumber: '241-35-500' }
    );
    assert.equal(out.checks.regNumber, 'exact');
  });
});

describe('the university name in the card text', () => {
  it('is found among OCR noise, and another university is not mistaken for it', () => {
    const { matchUniversity } = require('../src/utils/autoVerify/decide');
    assert.equal(matchUniversity('uN Daffodil University', ['daffodil']), true);
    assert.equal(matchUniversity('| i 8 Daffodil University', ['daffodil']), true);
    assert.equal(matchUniversity('North South University', ['daffodil']), false);
  });
});
