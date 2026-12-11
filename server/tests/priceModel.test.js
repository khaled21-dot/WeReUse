/**
 * Unit tests for WeReUse AI Assistant's price model (no database needed).
 * Run with:  npm test
 */
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

const { generateDataset } = require('../src/ai/generateDataset');
const pm = require('../src/ai/priceModel');
const { groupOf } = require('../src/ai/catalog');

let model;
const guess = (title, condition = 'good', usedMonths = 12, category = '') => pm.predict(model, { title, category, condition, usedMonths });

before(() => {
  model = pm.trainModel(generateDataset(12000));
});

describe('training data', () => {
  it('is deterministic and realistic', () => {
    const a = generateDataset(50, 1);
    const b = generateDataset(50, 1);
    assert.deepEqual(a, b);
    for (const row of generateDataset(500)) {
      assert.ok(row.title.length >= 2);
      assert.ok(row.price > 0 && Number.isInteger(row.price));
      assert.ok(['new', 'like_new', 'good', 'fair', 'poor'].includes(row.condition));
      if (row.condition === 'new') assert.equal(row.usedMonths, 0);
    }
  });
});

// Real-world checks. New prices in Bangladesh (late 2026, Bangladeshi retailer / price-list sites):
// Redmi Note 15 5G 8/256 ~37k, Galaxy A56 ~60k (the A57 is newer), iPhone 15 ~77k, iPhone 17 Pro Max
// ~170k, MacBook Air M2 ~98k, HP Victus ~112k. Used phones keep ~65-80% when like new, mid-range
// Android ~25-33% after 3 years, iPhones ~45-55%. The typical price must land in these bands.
const ANCHORS = [
  ['Redmi Note 15 5g', 'Electronics', 'like_new', 5, 20000, 30000], // the example from the screenshot
  ['Redmi Note 15 5G 8/256', 'Mobiles', 'like_new', 5, 20000, 30000],
  ['Samsung Galaxy A56 8/256', 'Electronics', 'good', 12, 21000, 36000],
  ['iPhone 15 128gb', 'Electronics', 'good', 18, 36000, 58000],
  ['iPhone 17 Pro Max 256gb', 'Electronics', 'like_new', 3, 112000, 175000],
  ['Infinix Hot 60', 'Electronics', 'good', 10, 4000, 8500],
  ['MacBook Air M2 8/256', 'Electronics', 'good', 24, 42000, 70000],
  ['HP Victus ryzen 5 rtx 4050', 'Electronics', 'good', 12, 44000, 76000],
  ['Lenovo IdeaPad Slim 3 core i5 12th gen', 'Electronics', 'fair', 30, 13000, 27000],
  ['Casio fx-991ES calculator', 'Lab Equipment', 'good', 12, 650, 1300],
  ['Thomas calculus textbook', 'Books', 'fair', 24, 280, 750],
];

describe('real-world price checks', () => {
  for (const [title, category, condition, usedMonths, lo, hi] of ANCHORS) {
    it(`${title} (${condition}, ${usedMonths} months): ৳${lo}-${hi}`, () => {
      const p = guess(title, condition, usedMonths, category);
      assert.ok(p.typical >= lo && p.typical <= hi, `typical ৳${Math.round(p.typical)}`);
    });
  }
});

describe('the model', () => {
  it('is accurate on items it has never seen (held-out data)', () => {
    const h = model.metrics.holdout;
    assert.ok(h.r2 > 0.95, `R² ${h.r2}`);
    assert.ok(h.mape < 0.28, `average error ${h.mape}`);
    assert.ok(h.rangeCoverage > 0.5 && h.rangeCoverage < 0.8, `range coverage ${h.rangeCoverage}`);
    // the hybrid is at least as good as plain ridge regression
    assert.ok(h.mape <= model.metrics.ridgeOnlyHoldout.mape + 0.01);
  });

  it('knows that laptops cost more than pen drives, and MacBooks more than Acers', () => {
    assert.ok(guess('Dell laptop core i5').typical > 10 * guess('Sandisk pen drive 32gb').typical);
    assert.ok(guess('Apple MacBook Air').typical > 1.5 * guess('Acer laptop').typical);
    assert.ok(guess('Apple iPhone 128gb').typical > guess('Realme phone').typical);
  });

  it('lowers the price for worse condition and longer use', () => {
    const fresh = guess('Casio fx-991ES calculator', 'new', 0).typical;
    const good = guess('Casio fx-991ES calculator', 'good', 12).typical;
    const poor = guess('Casio fx-991ES calculator', 'poor', 48).typical;
    assert.ok(fresh > good && good > poor, `${fresh} > ${good} > ${poor}`);
  });

  it('gives a range around the typical price, and is honest when it does not know an item', () => {
    const known = guess('Samsung monitor 24 inch');
    assert.ok(known.low < known.typical && known.typical < known.high);
    assert.equal(known.confidence, 'high');

    const unknown = guess('hand made clay pot', 'good', 3, 'Decor');
    assert.equal(unknown.confidence, 'low');
    assert.ok(unknown.high / unknown.low > known.high / known.low, 'unknown items get a wider range');
  });

  it('explains itself: wear and use, the similar items it knows, and what it recognised', () => {
    const p = guess('Dell Inspiron 15 laptop core i7', 'fair', 30);
    assert.ok(p.factors.some((f) => /Fair condition, used 2.5 years/.test(f.label) && f.effect < 0));
    assert.equal(p.comparables.length, 3);
    assert.ok(p.comparables.every((c) => /dell|inspiron/i.test(c.title) && c.price > 0 && c.source === 'training_example'));
    assert.deepEqual(guess('Redmi Note 15 qwertyzz').unrecognised, ['qwertyzz']);
  });

  it('is less sure about a model number it has never seen', () => {
    assert.equal(guess('Redmi Note 15 5G', 'new', 0).confidence, 'high');
    assert.notEqual(guess('Redmi Note 19 5G', 'new', 0).confidence, 'high');
  });

  it('reads titles however students type them', () => {
    assert.deepEqual(pm.tokenize('Galaxy A 56 8/256').filter((t) => !t.includes(' ')), ['galaxy', 'a56', 'ram8', '256gb']);
    assert.ok(pm.tokenize('Galaxy S25+').includes('plus'));
    assert.ok(pm.tokenize('16GB RAM 512 GB').includes('ram16'));
  });

  it('survives saving to JSON and loading again', () => {
    const copy = pm.hydrate(JSON.parse(JSON.stringify(pm.toJSON(model))));
    const input = { title: 'Yamaha acoustic guitar', category: 'Music', condition: 'good', usedMonths: 10 };
    assert.equal(Math.round(pm.predict(copy, input).typical), Math.round(pm.predict(model, input).typical));
  });

  it('maps any admin-made category name to a group', () => {
    assert.equal(groupOf('Mobile Phones'), 'electronics');
    assert.equal(groupOf('Lab Equipment'), 'stationery');
    assert.equal(groupOf('Text Books'), 'books');
    assert.equal(groupOf('Something odd'), 'other');
  });

  it('solves linear systems exactly', () => {
    // [[4,2],[2,3]] x = [2,5]  ->  x = [-0.5, 2]
    const x = pm.solveSPD(new Float64Array([4, 2, 2, 3]), new Float64Array([2, 5]), 2);
    assert.ok(Math.abs(x[0] + 0.5) < 1e-9 && Math.abs(x[1] - 2) < 1e-9);
  });
});
