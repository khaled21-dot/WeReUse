'use strict';
/**
 * WeReUse AI Assistant price model - a small machine-learning model written from scratch (no outside AI service).
 *
 * A hybrid of two classic methods, both working on the LOG of the price (so every effect is a
 * percentage - "core i7" +35%, "fair condition" -40% - which is how second-hand prices behave):
 *
 *  1. Ridge regression: log(price) = bias + title-word weights + category group + condition + age.
 *     Training solves (X'WX + lambda*I) w = X'Wy exactly (Cholesky). Besides its own guess, it tells
 *     us how much condition and months of use lower a price ("life effect").
 *  2. Nearest neighbours: the training items whose titles are most similar (TF-IDF cosine). Their
 *     prices are first corrected to "new" with the life effect, then to THIS item's condition and age.
 *
 * The two guesses are blended: the closer the neighbours, the more they count. Rows can carry a
 * weight, so real WeReUse sales count more than the generated training data.
 *
 * The fair price RANGE comes from how far off the model was on data it did not train on (held-out
 * residuals): typical * exp(+-z * sigma). Items the model does not recognise get a wider range.
 */
const { groupOf, GROUPS } = require('./catalog');

const MODEL_VERSION = 3; // 3: phone / laptop models, normalised titles, CG solver
const CONDITIONS = ['new', 'like_new', 'good', 'fair', 'poor'];
const CONDITION_WORDS = { new: 'New', like_new: 'Like new', good: 'Good', fair: 'Fair', poor: 'Poor' };
const RANGE_Z = 0.85; // about 60% of fair sales fall inside the range
// how the two methods are blended (tuned on held-out data - see scripts/trainPriceModel.js --tune)
const TUNING = { k: 12, minSim: 0.35, power: 3, alphaMin: 0, alphaMax: 0.3, alphaScale: 0.4 };
// Words that say nothing about the price (or repeat the condition field)
const STOP = new Set(
  'a an and the for with of in on to sale sell selling urgent urgently used new good fair poor condition like brand fresh almost very only price fixed negotiable bd bdt tk taka pcs item'.split(' ')
);

/** "Apple MacBook Air, core i5 (8GB)!" -> ["apple", "macbook", "air", "core", "i5", "8gb", "apple macbook", ...] */
/**
 * Writes model names the same way however students type them:
 *   "8/256", "8+256", "8gb/256gb" -> "ram8 256gb"   ·  "8gb ram" -> "ram8"
 *   "Galaxy A 56" -> "galaxy a56"  ·  "S25+" / "Pro+" -> "s25 plus" / "pro plus"  ·  "1 TB" -> "1tb"
 */
function normalise(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/(\d{1,2})\s*(?:gb)?\s*[/+]\s*(\d{2,4}|1tb)\s*(?:gb)?/g, (m, ram, rom) => ` ram${ram} ${rom === '1tb' ? '1tb' : `${rom}gb`} `)
    .replace(/(\d{1,2})\s*gb\s*ram/g, ' ram$1 ')
    .replace(/(\d+)\s*(gb|tb)\b/g, '$1$2')
    .replace(/([a-z0-9])\+/g, '$1 plus')
    .replace(/\b([a-z])\s+(\d{1,3})\b/g, '$1$2');
}

function tokenize(title) {
  const words = normalise(title)
    .replace(/[^a-z0-9ঀ-৿\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((w) => w.length >= 2 && !STOP.has(w));
  const bigrams = [];
  for (let i = 0; i < words.length - 1; i += 1) bigrams.push(`${words[i]} ${words[i + 1]}`);
  return [...new Set([...words, ...bigrams])];
}

/**
 * The model's view of one item: a sparse list of [featureName, value].
 * input: { title, category (name), condition, usedMonths }
 */
function featuresOf(input) {
  const group = groupOf(input.category);
  const months = Math.max(0, Number(input.usedMonths) || 0);
  const age = Math.log1p(months); // the first months of use cost more value than later ones
  const f = [
    ['bias', 1],
    [`grp:${group}`, 1],
    [`cond:${CONDITIONS.includes(input.condition) ? input.condition : 'good'}`, 1],
    ['age', age],
    [`grp:${group}:age`, age],
  ];
  // Words can also change how fast an item loses value ("iphone", "macbook" keep it better):
  // use:<word> = 1 for a used item, age:<word> = log(1 + months). Single words only.
  const used = (input.condition && input.condition !== 'new') || months > 0 ? 1 : 0;
  for (const t of tokenize(input.title)) {
    f.push([`tok:${t}`, 1]);
    if (used && !t.includes(' ')) {
      f.push([`use:${t}`, 1]);
      f.push([`age:${t}`, age]);
    }
  }
  return { features: f, group };
}

// ---------- linear algebra ----------
/**
 * Conjugate gradient for (X'WX + D) w = b without ever building the d*d matrix: X is kept sparse.
 * Used for training (thousands of features); solveSPD below is the exact method for small systems.
 */
function solveCG(rows, diag, b, d, { iterations = 600, tolerance = 1e-8 } = {}) {
  const mul = (v) => {
    const out = new Float64Array(d);
    for (const { idx, val, w } of rows) {
      let dot = 0;
      for (let p = 0; p < idx.length; p += 1) dot += val[p] * v[idx[p]];
      dot *= w;
      for (let p = 0; p < idx.length; p += 1) out[idx[p]] += dot * val[p];
    }
    for (let i = 0; i < d; i += 1) out[i] += diag[i] * v[i];
    return out;
  };
  // Jacobi preconditioner: the diagonal of X'WX + D
  const pre = new Float64Array(d).fill(0);
  for (const { idx, val, w } of rows) for (let p = 0; p < idx.length; p += 1) pre[idx[p]] += w * val[p] * val[p];
  for (let i = 0; i < d; i += 1) pre[i] = 1 / (pre[i] + diag[i]);

  const x = new Float64Array(d);
  const r = Float64Array.from(b);
  const z = r.map((v, i) => v * pre[i]);
  const p = Float64Array.from(z);
  let rz = r.reduce((s, v, i) => s + v * z[i], 0);
  const bNorm = Math.sqrt(b.reduce((s, v) => s + v * v, 0)) || 1;
  for (let it = 0; it < iterations; it += 1) {
    const Ap = mul(p);
    const alpha = rz / p.reduce((s, v, i) => s + v * Ap[i], 0);
    for (let i = 0; i < d; i += 1) {
      x[i] += alpha * p[i];
      r[i] -= alpha * Ap[i];
    }
    if (Math.sqrt(r.reduce((s, v) => s + v * v, 0)) / bNorm < tolerance) break;
    for (let i = 0; i < d; i += 1) z[i] = r[i] * pre[i];
    const rzNew = r.reduce((s, v, i) => s + v * z[i], 0);
    const beta = rzNew / rz;
    rz = rzNew;
    for (let i = 0; i < d; i += 1) p[i] = z[i] + beta * p[i];
  }
  return x;
}

/** Solves A x = b for a symmetric positive-definite A (Cholesky). A is a flat d*d Float64Array. */
function solveSPD(A, b, d) {
  const L = new Float64Array(d * d);
  for (let i = 0; i < d; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let sum = A[i * d + j];
      for (let k = 0; k < j; k += 1) sum -= L[i * d + k] * L[j * d + k];
      if (i === j) L[i * d + i] = Math.sqrt(Math.max(sum, 1e-12));
      else L[i * d + j] = sum / L[j * d + j];
    }
  }
  const y = new Float64Array(d);
  for (let i = 0; i < d; i += 1) {
    let sum = b[i];
    for (let k = 0; k < i; k += 1) sum -= L[i * d + k] * y[k];
    y[i] = sum / L[i * d + i];
  }
  const x = new Float64Array(d);
  for (let i = d - 1; i >= 0; i -= 1) {
    let sum = y[i];
    for (let k = i + 1; k < d; k += 1) sum -= L[k * d + i] * x[k];
    x[i] = sum / L[i * d + i];
  }
  return x;
}

/**
 * rows: [{ title, category, condition, usedMonths, price, weight? }]
 * Returns the raw fitted parameters { names, weights }.
 */
function fit(rows, { lambda = 1.2, minWordCount = 3 } = {}) {
  // vocabulary: words seen in at least `minWordCount` rows (rare words would only memorise noise)
  const counts = new Map();
  const prepared = rows.map((r) => {
    const { features } = featuresOf(r);
    features.forEach(([name]) => counts.set(name, (counts.get(name) || 0) + 1));
    return { features, y: Math.log(r.price), w: r.weight || 1 };
  });
  const wordFeature = (name) => name.startsWith('tok:') || name.startsWith('use:') || name.startsWith('age:');
  const names = [...counts.entries()].filter(([name, n]) => !wordFeature(name) || n >= minWordCount).map(([name]) => name);
  const index = new Map(names.map((n, i) => [n, i]));
  const d = names.length;

  const sparse = [];
  const b = new Float64Array(d);
  for (const { features, y, w } of prepared) {
    const idx = [];
    const val = [];
    for (const [name, v] of features) {
      const i = index.get(name);
      if (i !== undefined && v !== 0) {
        idx.push(i);
        val.push(v);
      }
    }
    for (let q = 0; q < idx.length; q += 1) b[idx[q]] += w * val[q] * y;
    sparse.push({ idx, val, w });
  }
  // ridge penalty on everything except the bias
  const diag = new Float64Array(d);
  // Category groups and the word x wear features are penalised more: the title should explain most of
  // the price (students file items under loose categories), and wear differences need clear evidence.
  for (let i = 0; i < d; i += 1) {
    const n = names[i];
    diag[i] = n === 'bias' ? 1e-6 : n.startsWith('grp:') ? lambda * 4 : n.startsWith('use:') || n.startsWith('age:') ? lambda * 3 : lambda;
  }

  const weights = solveCG(sparse, diag, b, d);
  return { names, weights: Array.from(weights) };
}

/** log-price prediction + the pieces it was made of */
function rawPredict(params, input) {
  const index = params.index || (params.index = new Map(params.names.map((n, i) => [n, i])));
  const { features, group } = featuresOf(input);
  let total = 0;
  const parts = [];
  let knownWords = 0;
  let words = 0;
  for (const [name, v] of features) {
    if (name.startsWith('tok:')) words += 1;
    const i = index.get(name);
    if (i === undefined) continue;
    if (name.startsWith('tok:')) knownWords += 1;
    const c = params.weights[i] * v;
    total += c;
    parts.push({ name, contribution: c });
  }
  return { log: total, parts, group, knownWords, words };
}

// ---------- nearest neighbours ----------
const weightOf = (params, name) => {
  const i = params.index.get(name);
  return i === undefined ? 0 : params.weights[i];
};

/** How much condition + months of use change log(price), compared with a new, unused item */
function lifeEffect(params, input, group) {
  const cond = CONDITIONS.includes(input.condition) ? input.condition : 'good';
  const months = Math.max(0, Number(input.usedMonths) || 0);
  const age = Math.log1p(months);
  let effect = weightOf(params, `cond:${cond}`) - weightOf(params, 'cond:new') + (weightOf(params, 'age') + weightOf(params, `grp:${group}:age`)) * age;
  if (cond !== 'new' || months > 0) {
    for (const t of tokenize(input.title)) {
      if (!t.includes(' ')) effect += weightOf(params, `use:${t}`) + weightOf(params, `age:${t}`) * age;
    }
  }
  return effect;
}

/** Compact copy of the training rows + TF-IDF numbers, stored inside the model */
function buildNeighbours(params, rows) {
  const df = new Map();
  const docs = rows.map((r) => {
    const tokens = tokenize(r.title);
    tokens.forEach((t) => df.set(t, (df.get(t) || 0) + 1));
    const group = groupOf(r.category);
    return [r.title, Number((Math.log(r.price) - lifeEffect(params, r, group)).toFixed(4)), r.weight || 1, r.price, r.condition, r.usedMonths || 0];
  });
  const n = docs.length;
  const idf = {};
  for (const [t, c] of df) idf[t] = Math.log((n + 1) / (c + 1)) + 1;
  // doc: [title, log price corrected to "new", weight (real sales > 1), price, condition, months used]
  return { idf, docs };
}

function indexNeighbours(nb) {
  const inverted = new Map();
  nb.tokens = nb.docs.map(([title]) => tokenize(title));
  const norms = nb.tokens.map((tokens, i) => {
    let sq = 0;
    for (const t of tokens) {
      const v = nb.idf[t] || 0;
      sq += v * v;
      if (!inverted.has(t)) inverted.set(t, []);
      inverted.get(t).push(i);
    }
    return Math.sqrt(sq) || 1;
  });
  nb.inverted = inverted;
  nb.norms = norms;
}

/** the most similar training items: [{ i, sim }] */
function nearest(nb, tokens, k = TUNING.k) {
  if (!nb.inverted) indexNeighbours(nb);
  const scores = new Map();
  let qsq = 0;
  for (const t of tokens) {
    const v = nb.idf[t];
    if (!v) continue;
    qsq += v * v;
    for (const i of nb.inverted.get(t) || []) scores.set(i, (scores.get(i) || 0) + v * v);
  }
  const qn = Math.sqrt(qsq) || 1;
  return [...scores.entries()]
    .map(([i, dot]) => ({ i, sim: dot / (qn * nb.norms[i]) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, k);
}

/** The hybrid guess for one item: { log, ridgeLog, knnLog, maxSim, neighbours, ... } */
function hybridPredict(model, input) {
  const r = rawPredict(model, input);
  const tokens = tokenize(input.title);
  const near = nearest(model.neighbours, tokens).filter((x) => x.sim >= TUNING.minSim);
  const maxSim = near.length ? near[0].sim : 0;
  let log = r.log;
  let knnLog = null;
  if (near.length) {
    const life = lifeEffect(model, input, r.group);
    let sw = 0;
    let sum = 0;
    for (const { i, sim } of near) {
      const [, adjusted, w] = model.neighbours.docs[i];
      const weight = sim ** TUNING.power * w;
      sw += weight;
      sum += weight * (adjusted + life);
    }
    knnLog = sum / sw;
    const alpha = Math.min(TUNING.alphaMax, Math.max(TUNING.alphaMin, maxSim * TUNING.alphaScale)); // trust close neighbours more
    log = alpha * knnLog + (1 - alpha) * r.log;
  }
  return { ...r, log, ridgeLog: r.log, knnLog, maxSim, neighbourCount: near.length, near };
}

function metricsFor(model, rows) {
  let absErr = 0;
  let absPct = 0;
  let ssRes = 0;
  let ssTot = 0;
  const logs = rows.map((r) => Math.log(r.price));
  const meanLog = logs.reduce((a, b) => a + b, 0) / Math.max(1, logs.length);
  const residuals = [];
  rows.forEach((r, i) => {
    const p = hybridPredict(model, r).log;
    const res = logs[i] - p;
    residuals.push(res);
    ssRes += res * res;
    ssTot += (logs[i] - meanLog) ** 2;
    const price = Math.exp(p);
    absErr += Math.abs(price - r.price);
    absPct += Math.abs(price - r.price) / r.price;
  });
  const n = Math.max(1, rows.length);
  const sigma = Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / n);
  const inRange = residuals.filter((r) => Math.abs(r) <= RANGE_Z * sigma).length / n;
  return { mae: Math.round(absErr / n), mape: absPct / n, r2: ssTot ? 1 - ssRes / ssTot : 0, sigma, rangeCoverage: inRange, samples: rows.length };
}

/** ridge + neighbours from a set of rows */
function build(rows, lambda) {
  const params = fit(rows, { lambda });
  params.index = new Map(params.names.map((n, i) => [n, i]));
  params.neighbours = buildNeighbours(params, rows);
  return params;
}

/**
 * Trains a model: checks it on 20% held-out rows first (honest accuracy numbers), then trains the final
 * model on everything. Returns a plain JSON-able object (see toJSON).
 */
function trainModel(rows, { seed = 7, lambda = 1.2 } = {}) {
  if (rows.length < 50) throw new Error('Not enough training data (need at least 50 rows).');
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const shuffled = rows.map((r) => [rand(), r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
  const cut = Math.floor(shuffled.length * 0.8);
  const train = shuffled.slice(0, cut);
  const test = shuffled.slice(cut);

  const trial = build(train, lambda);
  const holdout = metricsFor(trial, test);
  const ridgeOnly = metricsFor({ ...trial, neighbours: { idf: {}, docs: [] } }, test);

  // how uncertain each category group is (wider ranges for groups with scattered prices)
  const groupSigma = {};
  for (const g of Object.keys(GROUPS)) {
    const inGroup = test.filter((r) => groupOf(r.category) === g);
    if (inGroup.length >= 15) groupSigma[g] = metricsFor(trial, inGroup).sigma;
  }

  const final = build(rows, lambda);
  return {
    version: MODEL_VERSION,
    algorithm: 'Hybrid: ridge regression on log(price) + TF-IDF nearest neighbours',
    trainedAt: new Date().toISOString(),
    lambda,
    names: final.names,
    weights: final.weights,
    neighbours: { idf: final.neighbours.idf, docs: final.neighbours.docs },
    sigma: holdout.sigma,
    groupSigma,
    index: final.index,
    metrics: {
      holdout: { mae: holdout.mae, mape: holdout.mape, r2: holdout.r2, rangeCoverage: holdout.rangeCoverage, samples: holdout.samples },
      ridgeOnlyHoldout: { mae: ridgeOnly.mae, mape: ridgeOnly.mape, r2: ridgeOnly.r2 },
      trainingRows: rows.length,
      vocabulary: final.names.filter((n) => n.startsWith('tok:')).length,
      features: final.names.length,
    },
  };
}

/** The model as plain JSON (without the in-memory lookup tables) */
function toJSON(model) {
  const { index, ...rest } = model;
  const { inverted, norms, tokens, ...nb } = model.neighbours;
  return { ...rest, neighbours: nb };
}

// ---------- predicting + explaining ----------
const pct = (logDelta) => Math.round((Math.exp(logDelta) - 1) * 100);

function describeUse(condition, months) {
  const cond = CONDITION_WORDS[condition] || 'Good';
  if (!months) return `${cond} condition`;
  const years = months / 12;
  const span = months < 12 ? `${months} month${months === 1 ? '' : 's'}` : `${years.toFixed(years < 3 ? 1 : 0).replace(/\.0$/, '')} year${years === 1 ? '' : 's'}`;
  return `${cond} condition, used ${span}`;
}

/**
 * Fair price estimate for one item.
 * input: { title, category, condition, usedMonths }
 * -> { typical, low, high, confidence, factors: [{ label, effect }], group, similarItems }
 */
function predict(model, input) {
  const r = hybridPredict(model, input);

  // how much of the title the model recognises (single words only - "redmi", "note", "15", "5g")
  const words = tokenize(input.title).filter((t) => !t.includes(' '));
  const known = words.filter((t) => model.neighbours.idf[t]).length;
  const coverage = words.length ? known / words.length : 0;
  // a model number it has never seen next to a known name ("note 16") - e.g. a brand-new generation
  const unseenModel = tokenize(input.title).some((t) => t.includes(' ') && /\d/.test(t) && !model.neighbours.idf[t]);

  let confidence = 'high';
  let widen = 1;
  if ((r.maxSim < 0.3 && r.knownWords === 0) || coverage < 0.34) {
    confidence = 'low';
    widen = 2;
  } else if (r.maxSim < 0.55 || r.neighbourCount < 3 || coverage < 0.75 || unseenModel) {
    confidence = 'medium';
    widen = 1.35;
  }
  const sigma = (model.groupSigma[r.group] || model.sigma) * widen;

  const factors = [];
  const months = Math.max(0, Number(input.usedMonths) || 0);
  const cond = CONDITIONS.includes(input.condition) ? input.condition : 'good';
  if (cond !== 'new' || months > 0) {
    factors.push({ label: describeUse(cond, months), effect: pct(lifeEffect(model, input, r.group)) });
  }
  // the most similar items it knows (training examples, or real sales on WeReUse)
  // among the closest titles, show the ones whose condition and age are most like this item's
  const comparables = r.near
    .slice(0, 8)
    .map((x) => {
      const doc = model.neighbours.docs[x.i];
      return { ...x, closeness: x.sim - Math.abs(Math.log1p(doc[5]) - Math.log1p(months)) * 0.15 - (doc[4] === cond ? 0 : 0.1) };
    })
    .sort((a, b) => b.closeness - a.closeness)
    .slice(0, 3)
    .map(({ i }) => {
    const [title, , weight, price, condition, usedMonths] = model.neighbours.docs[i];
    return { title, price, condition, usedMonths, source: weight > 1 ? 'wereuse_sale' : 'training_example' };
  });

  return {
    typical: Math.exp(r.log),
    low: Math.exp(r.log - RANGE_Z * sigma),
    high: Math.exp(r.log + RANGE_Z * sigma),
    confidence,
    group: r.group,
    groupLabel: GROUPS[r.group].label,
    similarItems: r.neighbourCount,
    factors,
    comparables,
    recognised: words.filter((t) => model.neighbours.idf[t]),
    unrecognised: words.filter((t) => !model.neighbours.idf[t]),
  };
}

/** Re-creates the lookup index after loading a model from JSON. */
function hydrate(model) {
  model.index = new Map(model.names.map((n, i) => [n, i]));
  indexNeighbours(model.neighbours);
  return model;
}

module.exports = { TUNING, MODEL_VERSION, normalise, tokenize, solveCG, featuresOf, fit, trainModel, predict, hydrate, toJSON, metricsFor, solveSPD, lifeEffect, RANGE_Z };
