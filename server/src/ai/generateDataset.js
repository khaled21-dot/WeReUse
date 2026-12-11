'use strict';
/**
 * Generates WeReUse AI Assistant's training ("test") data: realistic second-hand sales of the items in catalog.js.
 * Deterministic: the same seed always gives the same rows, so training results are repeatable.
 *
 * Row: { title, category, condition, usedMonths, price }
 *
 * The selling price follows how student marketplaces behave:
 *   new price x brand x extras x condition x yearly loss of value x a little random noise
 */
const { CATALOG, GROUPS } = require('./catalog');
const { generateDevices } = require('./devices');

/** Small fast seeded random number generator (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What a buyer pays compared with a NEW item, by condition (before age)
// (calibrated on Bangladeshi second-hand listings: mid-range Android keeps ~25-33% after 3 years)
const CONDITION_FACTOR = { new: 0.9, like_new: 0.78, good: 0.66, fair: 0.52, poor: 0.32 };
// Months of use typical for each condition [min, max]
const USED_MONTHS = { new: [0, 0], like_new: [1, 8], good: [3, 24], fair: [10, 48], poor: [18, 84] };
const CONDITIONS = ['new', 'like_new', 'good', 'good', 'fair', 'fair', 'poor']; // "good"/"fair" are the most common

const roundPrice = (p) => {
  const step = p >= 20000 ? 500 : p >= 5000 ? 100 : p >= 1000 ? 50 : 10;
  return Math.max(step, Math.round(p / step) * step);
};

/**
 * count rows in total: `deviceShare` of them phones + laptops (devices.js), the rest everything else (catalog.js).
 */
function generateDataset(count = 12000, seed = 20261124, { deviceShare = 0.45 } = {}) {
  const rand = rng(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const between = (min, max) => min + rand() * (max - min);
  // roughly normal noise (sum of uniforms)
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.732;

  const usedMonthsFor = (condition) => {
    const [mMin, mMax] = USED_MONTHS[condition];
    return condition === 'new' ? 0 : Math.round(between(mMin, mMax));
  };

  const rows = generateDevices(Math.round(count * deviceShare), { rand, pick, between, gauss, conditionFactor: CONDITION_FACTOR, usedMonthsFor, roundPrice });
  const others = count - rows.length;
  for (let i = 0; i < others; i += 1) {
    const item = pick(CATALOG);
    const [brandNames, brandFactor] = pick(item.brands);
    const brand = pick(brandNames.split('|')); // "Apple iPhone" or just "iPhone"
    const name = pick(item.names);
    let extraFactor = 1;
    const extras = [];
    if (item.extras.length && rand() < 0.55) {
      const [text, factor] = pick(item.extras);
      extras.push(text);
      extraFactor *= factor;
    }
    const condition = pick(CONDITIONS);
    const [mMin, mMax] = USED_MONTHS[condition];
    const usedMonths = condition === 'new' ? 0 : Math.round(between(mMin, mMax));

    const newPrice = between(item.new[0], item.new[1]) * brandFactor * extraFactor;
    const ageLoss = Math.exp(-item.decay * (usedMonths / 12));
    const noise = Math.exp(gauss() * 0.11);
    const price = roundPrice(newPrice * CONDITION_FACTOR[condition] * ageLoss * noise);

    // titles the way students type them: "Dell laptop core i5", "Casio fx-991ES calculator (original)"
    const dropName = brand && brandNames.includes('|') && rand() < 0.35;
    const parts = [brand, dropName ? '' : name, ...extras].filter(Boolean);
    const title = rand() < 0.2 ? `${parts.join(' ')} for sale` : parts.join(' ');
    rows.push({ title, category: GROUPS[item.group].label, condition, usedMonths, price });
  }
  // Students file items loosely ("calculator" under Lab Equipment, phones under Gadgets): relabel 20%
  const labels = Object.values(GROUPS).map((g) => g.label).concat(['Gadgets', 'Mobiles', 'Lab Equipment', 'Others', 'Hostel Stuff']);
  for (const row of rows) if (rand() < 0.2) row.category = pick(labels);

  // mix devices and other items (seeded shuffle)
  return rows.map((r) => [rand(), r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

module.exports = { generateDataset, roundPrice, rng, CONDITION_FACTOR };
