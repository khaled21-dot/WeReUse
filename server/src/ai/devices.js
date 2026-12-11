'use strict';
/**
 * WeReUse AI Assistant - phones and laptops in detail (the items whose price depends most on the exact model).
 *
 * Prices are NEW prices in Bangladesh (taka), late 2026, taken from Bangladeshi retailer and price-list
 * sites (official prices where available). Example anchors:
 *   Redmi Note 15 5G 8/256 ~36,999 · Galaxy A56 8/256 ~60,000 · Galaxy A36 ~47,000 · iPhone 17 ~110,000
 *   iPhone 16 ~90,000 · iPhone 15 ~77,000 · Infinix Note 60 ~15,000 · MacBook Air M4 from ~122,000
 *   Lenovo IdeaPad 35-80k · HP Victus ~98-140k · Asus Vivobook ~65-72k
 * Older generations cost less (each step back roughly `genStep` of the newer one's price).
 * `retain` > 1 means the brand keeps its value better second-hand (iPhones ~45-55% after 3 years,
 * mid-range Android ~25-33%).
 *
 * A device can never have been used longer than it has been on sale: a phone generation is about a
 * year older than the next one, so usage is capped at the model's age.
 *
 * A family: { aliases (how people write the brand + series), latest gen, price of the latest gen,
 *             genStep, oldest gen, variants [[text, factor]], decay (per year), retain }
 */

// ---------------- phones ----------------
const PHONES = [
  // Xiaomi
  { aliases: ['Redmi Note', 'Xiaomi Redmi Note'], latest: 15, price: 29000, genStep: 0.85, oldest: 10, variants: [['', 1], ['Pro', 1.3], ['Pro+', 1.55], ['Pro Plus', 1.55]], fiveG: 1.27, decay: 0.2 },
  { aliases: ['Redmi', 'Xiaomi Redmi'], latest: 15, price: 17000, genStep: 0.86, oldest: 9, variants: [['', 1], ['C', 0.78], ['A', 0.6]], fiveG: 1.15, decay: 0.22, suffix: true },
  { aliases: ['Poco X', 'Xiaomi Poco X'], latest: 8, price: 33000, genStep: 0.85, oldest: 4, variants: [['', 1], ['Pro', 1.25]], decay: 0.2 },
  { aliases: ['Poco F', 'Xiaomi Poco F'], latest: 8, price: 52000, genStep: 0.85, oldest: 4, variants: [['', 1], ['Pro', 1.3]], decay: 0.2 },
  { aliases: ['Poco M', 'Xiaomi Poco M'], latest: 8, price: 21000, genStep: 0.86, oldest: 4, variants: [['', 1], ['Pro', 1.2]], decay: 0.22 },
  { aliases: ['Xiaomi'], latest: 15, price: 95000, genStep: 0.82, oldest: 11, variants: [['', 1], ['T', 0.7], ['T Pro', 0.85], ['Pro', 1.3], ['Ultra', 1.6]], decay: 0.22 },
  // Samsung (Galaxy A: A06 / A16 / A26 / A36 / A56 - the tens digit is the tier, the last digit the generation)
  { aliases: ['Samsung Galaxy A', 'Galaxy A', 'Samsung A'], tiers: { 0: 14000, 1: 27000, 2: 34000, 3: 47000, 5: 60000, 7: 52000 }, latest: 7, genStep: 0.86, oldest: 2, variants: [['', 1]], decay: 0.22 },
  { aliases: ['Samsung Galaxy M', 'Galaxy M'], tiers: { 1: 18000, 3: 26000, 5: 38000 }, latest: 6, genStep: 0.86, oldest: 2, variants: [['', 1]], decay: 0.24 },
  { aliases: ['Samsung Galaxy S', 'Galaxy S', 'Samsung S'], latest: 26, price: 115000, genStep: 0.82, oldest: 20, variants: [['', 1], ['Plus', 1.22], ['+', 1.22], ['Ultra', 1.6], ['FE', 0.6]], decay: 0.2, retain: 1.03 },
  { aliases: ['Samsung Galaxy Z Flip', 'Galaxy Z Flip', 'Z Flip'], latest: 7, price: 120000, genStep: 0.8, oldest: 4, variants: [['', 1]], decay: 0.25 },
  // Apple
  { aliases: ['iPhone', 'Apple iPhone'], latest: 17, price: 110000, genStep: 0.84, oldest: 11, variants: [['', 1], ['Pro', 1.32], ['Pro Max', 1.52], ['Plus', 1.12], ['mini', 0.8], ['e', 0.82], ['Air', 1.18]], decay: 0.13, retain: 1.15, apple: true },
  // others
  { aliases: ['Realme'], latest: 15, price: 32000, genStep: 0.85, oldest: 9, variants: [['', 1], ['Pro', 1.3], ['Pro+', 1.55]], decay: 0.24 },
  { aliases: ['Realme C'], latest: 75, price: 16000, genStep: 0.9, oldest: 51, step: 2, variants: [['', 1]], decay: 0.26 },
  { aliases: ['Realme Narzo', 'Narzo'], latest: 90, price: 19000, genStep: 0.88, oldest: 50, step: 10, variants: [['', 1], ['Pro', 1.25], ['x', 0.85]], decay: 0.25 },
  { aliases: ['Realme GT'], latest: 8, price: 60000, genStep: 0.85, oldest: 5, variants: [['', 1], ['Pro', 1.4]], decay: 0.22 },
  { aliases: ['Oppo A', 'Oppo'], latest: 6, price: 19000, genStep: 0.88, oldest: 3, tiers: { 1: 15000, 3: 19000, 5: 23000, 7: 27000, 9: 31000 }, variants: [['', 1], ['x', 0.92]], decay: 0.25 },
  { aliases: ['Oppo Reno', 'Reno'], latest: 14, price: 52000, genStep: 0.85, oldest: 8, variants: [['', 1], ['F', 0.75], ['Pro', 1.35]], decay: 0.22 },
  { aliases: ['Vivo Y', 'Vivo'], latest: 4, price: 20000, genStep: 0.88, oldest: 1, tiers: { 0: 15000, 1: 17000, 2: 19000, 3: 22000 }, variants: [['', 1], ['s', 1.05]], decay: 0.25 },
  { aliases: ['Vivo V'], latest: 60, price: 48000, genStep: 0.86, oldest: 25, step: 5, variants: [['', 1], ['e', 0.82], ['Pro', 1.3]], decay: 0.22 },
  { aliases: ['Infinix Smart'], latest: 20, price: 9000, genStep: 0.9, oldest: 7, variants: [['', 1], ['Plus', 1.15]], decay: 0.3 },
  { aliases: ['Infinix Hot'], latest: 70, price: 12000, genStep: 0.9, oldest: 30, step: 10, variants: [['', 1], ['i', 0.85], ['Pro', 1.3]], decay: 0.28 },
  { aliases: ['Infinix Note'], latest: 60, price: 15000, genStep: 0.9, oldest: 30, step: 10, variants: [['', 1], ['Pro', 1.35]], decay: 0.27 },
  { aliases: ['Infinix GT'], latest: 30, price: 31000, genStep: 0.85, oldest: 10, step: 10, variants: [['', 1], ['Pro', 1.2]], decay: 0.25 },
  { aliases: ['Tecno Spark', 'Spark'], latest: 40, price: 11500, genStep: 0.9, oldest: 10, step: 10, variants: [['', 1], ['Go', 0.8], ['Pro', 1.25]], decay: 0.3 },
  { aliases: ['Tecno Camon', 'Camon'], latest: 50, price: 32000, genStep: 0.86, oldest: 20, step: 10, variants: [['', 1], ['Pro', 1.2], ['Ultra', 1.45]], decay: 0.25 },
  { aliases: ['Tecno Pova', 'Pova'], latest: 7, price: 21000, genStep: 0.88, oldest: 4, variants: [['', 1], ['Pro', 1.25]], decay: 0.27 },
  { aliases: ['OnePlus Nord', 'Nord'], latest: 5, price: 42000, genStep: 0.86, oldest: 2, variants: [['', 1], ['CE', 0.75]], decay: 0.22 },
  { aliases: ['OnePlus'], latest: 15, price: 90000, genStep: 0.83, oldest: 9, variants: [['', 1], ['R', 0.75], ['Pro', 1.2]], decay: 0.22 },
  { aliases: ['Google Pixel', 'Pixel'], latest: 10, price: 85000, genStep: 0.82, oldest: 6, variants: [['', 1], ['a', 0.6], ['Pro', 1.3], ['Pro XL', 1.45]], decay: 0.24 },
  { aliases: ['Motorola Moto G', 'Moto G'], latest: 86, price: 26000, genStep: 0.9, oldest: 54, step: 8, variants: [['', 1], ['Power', 0.9]], decay: 0.27 },
  { aliases: ['Honor X'], latest: 9, price: 30000, genStep: 0.87, oldest: 6, variants: [['', 1], ['c', 0.8], ['b', 1.1]], decay: 0.25 },
  { aliases: ['Walton Primo', 'Primo'], latest: 9, price: 9500, genStep: 0.9, oldest: 5, variants: [['', 1]], decay: 0.32 },
];

// RAM/storage written the Bangladeshi way ("8/256") or in words; factor vs the usual 8/256 (iPhone: vs 128/256)
const PHONE_STORAGE = [
  ['4/64', 0.72],
  ['4/128', 0.82],
  ['6/128', 0.9],
  ['8/128', 0.94],
  ['8/256', 1],
  ['12/256', 1.08],
  ['12/512', 1.2],
  ['128gb', 0.94],
  ['256gb', 1],
  ['512gb', 1.18],
];
const IPHONE_STORAGE = [
  ['128gb', 0.92],
  ['256gb', 1],
  ['512gb', 1.18],
  ['1tb', 1.36],
];
const PHONE_EXTRAS = [
  ['official', 1.05],
  ['unofficial', 0.9],
  ['with box', 1.03],
  ['full box', 1.04],
  ['no box', 0.95],
  ['dual sim', 1],
  ['battery health 85%', 0.95],
  ['minor scratch', 0.94],
];

// ---------------- laptops ----------------
const LAPTOPS = [
  { aliases: ['MacBook Air M4', 'Apple MacBook Air M4'], onMarket: 18, price: 128000, decay: 0.13, retain: 1.15, kind: 'mac' },
  { aliases: ['MacBook Air M3', 'Apple MacBook Air M3'], onMarket: 30, price: 112000, decay: 0.13, retain: 1.15, kind: 'mac' },
  { aliases: ['MacBook Air M2', 'Apple MacBook Air M2'], onMarket: 50, price: 98000, decay: 0.13, retain: 1.15, kind: 'mac' },
  { aliases: ['MacBook Air M1', 'Apple MacBook Air M1'], onMarket: 72, price: 82000, decay: 0.14, retain: 1.12, kind: 'mac' },
  { aliases: ['MacBook Pro M4', 'MacBook Pro M4 Pro'], onMarket: 24, price: 215000, decay: 0.13, retain: 1.12, kind: 'mac' },
  { aliases: ['MacBook Pro M3', 'MacBook Pro M3 Pro'], onMarket: 36, price: 185000, decay: 0.13, retain: 1.12, kind: 'mac' },
  { aliases: ['MacBook Pro M1', 'MacBook Pro M1 Pro'], onMarket: 60, price: 120000, decay: 0.14, retain: 1.1, kind: 'mac' },
  { aliases: ['Lenovo IdeaPad Slim 3', 'IdeaPad Slim 3', 'Lenovo IdeaPad 3'], price: 62000, decay: 0.2 },
  { aliases: ['Lenovo IdeaPad Slim 5', 'IdeaPad Slim 5', 'Lenovo IdeaPad 5'], price: 85000, decay: 0.2 },
  { aliases: ['Lenovo IdeaPad 1', 'IdeaPad 1'], price: 42000, decay: 0.22 },
  { aliases: ['Lenovo ThinkPad E14', 'ThinkPad E14', 'Lenovo ThinkPad E15'], price: 88000, decay: 0.17 },
  { aliases: ['Lenovo ThinkPad T480', 'ThinkPad T480', 'ThinkPad T470'], price: 40000, decay: 0.15, refurb: true },
  { aliases: ['Lenovo LOQ', 'LOQ'], price: 112000, decay: 0.2, gaming: true },
  { aliases: ['Lenovo Legion 5', 'Legion 5'], price: 165000, decay: 0.2, gaming: true },
  { aliases: ['Lenovo Yoga', 'Yoga Slim 7'], price: 120000, decay: 0.2 },
  { aliases: ['HP 15s', 'HP 250 G9', 'HP 250 G10', 'HP 15'], price: 52000, decay: 0.22 },
  { aliases: ['HP Pavilion 15', 'HP Pavilion 14', 'HP Pavilion'], price: 78000, decay: 0.2 },
  { aliases: ['HP Victus 15', 'HP Victus'], price: 112000, decay: 0.2, gaming: true },
  { aliases: ['HP Omen 16', 'HP Omen'], price: 170000, decay: 0.2, gaming: true },
  { aliases: ['HP EliteBook 840', 'HP EliteBook'], price: 45000, decay: 0.15, refurb: true },
  { aliases: ['Asus Vivobook 15', 'Asus Vivobook 14', 'Asus Vivobook', 'Vivobook'], price: 66000, decay: 0.21 },
  { aliases: ['Asus Zenbook 14', 'Asus Zenbook', 'Zenbook'], price: 115000, decay: 0.19 },
  { aliases: ['Asus TUF Gaming F15', 'Asus TUF Gaming', 'Asus TUF'], price: 105000, decay: 0.2, gaming: true },
  { aliases: ['Asus ROG Strix G16', 'Asus ROG Strix', 'ROG Strix'], price: 185000, decay: 0.19, gaming: true },
  { aliases: ['Acer Aspire 3', 'Acer Aspire Lite'], price: 48000, decay: 0.22 },
  { aliases: ['Acer Aspire 5', 'Acer Aspire 7'], price: 68000, decay: 0.21 },
  { aliases: ['Acer Nitro V', 'Acer Nitro 5', 'Acer Nitro'], price: 102000, decay: 0.2, gaming: true },
  { aliases: ['Acer Swift Go', 'Acer Swift 3'], price: 85000, decay: 0.2 },
  { aliases: ['Dell Inspiron 15', 'Dell Inspiron 14', 'Dell Inspiron'], price: 70000, decay: 0.2 },
  { aliases: ['Dell Vostro 15', 'Dell Vostro'], price: 62000, decay: 0.2 },
  { aliases: ['Dell Latitude 7490', 'Dell Latitude 5490', 'Dell Latitude'], price: 38000, decay: 0.15, refurb: true },
  { aliases: ['Dell XPS 13', 'Dell XPS 15', 'Dell XPS'], price: 185000, decay: 0.19 },
  { aliases: ['Dell G15', 'Dell Gaming G15'], price: 122000, decay: 0.2, gaming: true },
  { aliases: ['MSI GF63 Thin', 'MSI Thin GF63', 'MSI Thin 15'], price: 92000, decay: 0.21, gaming: true },
  { aliases: ['MSI Katana 15', 'MSI Katana'], price: 135000, decay: 0.2, gaming: true },
  { aliases: ['Walton Tamarind', 'Walton Passion', 'Walton laptop'], price: 36000, decay: 0.25 },
];
const CPUS = [
  ['core i3', 0.8],
  ['core i5', 1],
  ['core i7', 1.22],
  ['core i9', 1.55],
  ['ryzen 3', 0.8],
  ['ryzen 5', 1],
  ['ryzen 7', 1.18],
  ['celeron', 0.6],
  ['core 5', 1.05],
  ['core ultra 5', 1.12],
  ['core ultra 7', 1.3],
];
const CPU_GEN = [
  ['8th gen', 0.7],
  ['10th gen', 0.78],
  ['11th gen', 0.85],
  ['12th gen', 0.93],
  ['13th gen', 1],
  ['', 0.95],
];
const GPUS = [
  ['rtx 3050', 0.9],
  ['rtx 4050', 1],
  ['rtx 4060', 1.18],
  ['rtx 5050', 1.1],
  ['rtx 5060', 1.28],
  ['gtx 1650', 0.78],
];
const LAPTOP_MEMORY = [
  ['8gb ram', 0.94],
  ['16gb ram', 1.04],
  ['32gb ram', 1.2],
  ['8/512', 0.97],
  ['16/512', 1.04],
  ['16/1tb', 1.12],
  ['512gb ssd', 1],
  ['256gb ssd', 0.92],
  ['1tb ssd', 1.1],
];
const MAC_MEMORY = [
  ['8/256', 0.93],
  ['16/256', 1],
  ['16/512', 1.15],
  ['24/512', 1.3],
];
const LAPTOP_EXTRAS = [
  ['with charger', 1],
  ['with bag', 1.01],
  ['battery backup 4 hours', 0.97],
  ['warranty available', 1.05],
  ['minor scratches', 0.95],
];

/** Generates `count` phone + laptop sales. rand/pick/between/gauss come from generateDataset.js */
function generateDevices(count, { rand, pick, between, gauss, conditionFactor, usedMonthsFor, roundPrice }) {
  const rows = [];
  for (let i = 0; i < count; i += 1) {
    const phone = rand() < 0.68;
    const condition = pick(['new', 'like_new', 'like_new', 'good', 'good', 'good', 'fair', 'fair', 'poor']);
    let usedMonths = usedMonthsFor(condition);
    let onMarket = 72; // months this model has been on sale (caps the months of use)
    const parts = [];
    let newPrice;
    let decay;
    let retain = 1;

    if (phone) {
      const f = pick(PHONES);
      const alias = pick(f.aliases);
      const step = f.step || 1;
      const gens = [];
      for (let g = f.latest; g >= f.oldest; g -= step) gens.push(g);
      // newer generations are more common on campus
      const gi = Math.min(gens.length - 1, Math.floor(rand() * rand() * gens.length * 1.2));
      const gen = gens[gi];
      let model;
      let base;
      if (f.tiers) {
        const tier = pick(Object.keys(f.tiers));
        model = `${tier}${gen}`; // Galaxy A56 = tier 5, generation 6
        base = f.tiers[tier];
      } else {
        model = String(gen);
        base = f.price;
      }
      const [variant, vf] = pick(f.variants);
      newPrice = base * f.genStep ** gi * vf;
      onMarket = gi * 12 + 10; // the latest generation came out about 10 months ago
      const v = variant && (f.suffix || variant.length <= 1) && /^[a-zA-Z]$/.test(variant) ? `${model}${variant}` : [model, variant].filter(Boolean).join(' ');
      // "Galaxy A" + "56" -> "Galaxy A56", "Poco X" + "7 Pro" -> "Poco X7 Pro"
      if (/\s[A-Za-z]$/.test(alias)) parts.push(`${alias}${v}`);
      else parts.push(alias, v);
      if (f.fiveG) {
        const r = rand();
        if (r < 0.45) {
          parts.push('5G');
          newPrice *= f.fiveG;
        } else if (r < 0.65) parts.push('4G');
        else newPrice *= (1 + f.fiveG) / 2; // not said: could be either
      } else if (rand() < 0.3) parts.push('5G');
      if (rand() < 0.75) {
        const [s, sf] = pick(f.apple ? IPHONE_STORAGE : PHONE_STORAGE);
        parts.push(s);
        newPrice *= sf;
      }
      if (rand() < 0.35) {
        const [e, ef] = pick(PHONE_EXTRAS);
        parts.push(e);
        newPrice *= ef;
      }
      decay = f.decay;
      retain = f.retain || 1;
      if (rand() < 0.15) parts.push(pick(['phone', 'mobile', 'smartphone']));
    } else {
      const f = pick(LAPTOPS);
      parts.push(pick(f.aliases));
      newPrice = f.price;
      if (f.onMarket) onMarket = f.onMarket;
      if (f.kind === 'mac') {
        if (rand() < 0.7) {
          const [m, mf] = pick(MAC_MEMORY);
          parts.push(m);
          newPrice *= mf;
        }
      } else {
        if (rand() < 0.8) {
          const [c, cf] = pick(CPUS);
          const [g, gf] = pick(CPU_GEN);
          parts.push([c, /core i/.test(c) ? g : ''].filter(Boolean).join(' '));
          newPrice *= cf * (/core i/.test(c) ? gf : 1);
        }
        if (f.gaming && rand() < 0.7) {
          const [g, gf] = pick(GPUS);
          parts.push(g);
          newPrice *= gf;
        }
        if (rand() < 0.6) {
          const [m, mf] = pick(LAPTOP_MEMORY);
          parts.push(m);
          newPrice *= mf;
        }
        if (f.refurb && rand() < 0.5) parts.push('refurbished');
      }
      if (rand() < 0.3) {
        const [e, ef] = pick(LAPTOP_EXTRAS);
        parts.push(e);
        newPrice *= ef;
      }
      if (rand() < 0.4) parts.splice(1, 0, 'laptop');
      decay = f.decay;
      retain = f.retain || 1;
    }

    usedMonths = Math.min(usedMonths, Math.max(1, Math.round(onMarket * between(0.5, 1)))) * (condition === 'new' ? 0 : 1);
    const cond = Math.min(0.95, conditionFactor[condition] * (condition === 'new' ? 1 : retain));
    const price = roundPrice(newPrice * between(0.94, 1.06) * cond * Math.exp(-decay * (usedMonths / 12)) * Math.exp(gauss() * 0.08));
    rows.push({ title: parts.join(' '), category: 'Electronics', condition, usedMonths, price });
  }
  return rows;
}

module.exports = { PHONES, LAPTOPS, generateDevices };
