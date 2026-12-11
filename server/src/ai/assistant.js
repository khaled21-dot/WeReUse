'use strict';
/**
 * WeReUse AI Assistant - WeReUse's own assistant. This file runs the price model inside the server:
 *
 *   - training data = the generated dataset (src/ai/data/training-data.json) + REAL sales made with
 *     the demo wallet on WeReUse (they count 3x, so the assistant learns this campus's prices)
 *   - the trained model is saved to STORAGE_DIR/ai/price-model.json and loaded on start
 *   - it retrains by itself every few hours when new sales happened, or when an admin asks
 *   - estimate() / checkListing() turn a prediction into friendly advice for buyers and sellers
 */
const fs = require('fs');
const path = require('path');
const { STORAGE_DIR } = require('../config/env');
const { generateDataset, roundPrice } = require('./generateDataset');
const priceModel = require('./priceModel');

const ASSISTANT_NAME = 'WeReUse AI Assistant';
const DATA_FILE = path.join(__dirname, 'data', 'training-data.json');
const MODEL_DIR = path.join(STORAGE_DIR, 'ai');
const MODEL_FILE = path.join(MODEL_DIR, 'price-model.json');
const REAL_SALE_WEIGHT = 3;
const RETRAIN_EVERY_MS = 6 * 60 * 60 * 1000;

let model = null; // the trained, ready-to-use model
let training = null; // the running training (a promise), so two never run at once

const monthsOf = (usedFor) => {
  if (!usedFor || !usedFor.value) return 0;
  const per = { days: 1 / 30, weeks: 0.23, months: 1, years: 12 };
  return Math.round(usedFor.value * (per[usedFor.unit] || 1));
};

/** The generated training rows (from the JSON file, or generated in memory if the file is missing) */
function syntheticRows() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return generateDataset();
  }
}

/** Real WeReUse sales: what a buyer actually paid, with the item's details */
async function realSaleRows() {
  const Order = require('../models/Order');
  const orders = await Order.find({ status: 'completed' })
    .select('amount listing')
    .populate({ path: 'listing', select: 'title condition usedFor category', populate: { path: 'category', select: 'name' } })
    .lean();
  return orders
    .filter((o) => o.listing && o.listing.title && o.amount > 0)
    .map((o) => ({
      title: o.listing.title,
      category: (o.listing.category && o.listing.category.name) || '',
      condition: o.listing.condition,
      usedMonths: monthsOf(o.listing.usedFor),
      price: o.amount,
      weight: REAL_SALE_WEIGHT,
    }));
}

function save(trained) {
  try {
    fs.mkdirSync(MODEL_DIR, { recursive: true });
    fs.writeFileSync(MODEL_FILE, JSON.stringify(priceModel.toJSON(trained)));
  } catch (err) {
    console.error('WeReUse AI Assistant: could not save the model:', err.message);
  }
}

function loadFromDisk() {
  try {
    const raw = JSON.parse(fs.readFileSync(MODEL_FILE, 'utf8'));
    if (raw.version !== priceModel.MODEL_VERSION) return null; // trained by an older version: train again
    return priceModel.hydrate(raw);
  } catch {
    return null;
  }
}

/** Trains a fresh model now. reason is only for the log / admin page. */
async function train(reason = 'manual', { includeRealSales = true } = {}) {
  if (training) return training;
  training = (async () => {
    const started = Date.now();
    const synthetic = syntheticRows();
    let real = [];
    if (includeRealSales) {
      try {
        real = await realSaleRows();
      } catch (err) {
        console.error('WeReUse AI Assistant: could not read real sales, training on generated data only:', err.message);
      }
    }
    const trained = priceModel.trainModel([...synthetic, ...real]);
    trained.training = { reason, syntheticRows: synthetic.length, realSales: real.length, seconds: (Date.now() - started) / 1000 };
    save(trained);
    model = priceModel.hydrate(trained);
    return model;
  })();
  try {
    return await training;
  } finally {
    training = null;
  }
}

/** The ready model: from memory, from disk, or trained now (takes well under a second). */
async function getModel() {
  if (model) return model;
  model = loadFromDisk();
  if (model) return model;
  return train('first start');
}

/** Retrain if real sales happened since the model was trained. Never throws. */
async function retrainIfNewSales() {
  try {
    const current = await getModel();
    const Order = require('../models/Order');
    const newer = await Order.exists({ createdAt: { $gt: new Date(current.trainedAt) } });
    if (newer) {
      await train('new sales');
      console.log('WeReUse AI Assistant: retrained with the latest sales.');
    }
  } catch (err) {
    console.error('WeReUse AI Assistant: retraining failed:', err.message);
  }
}

/** Called by server.js: load (or train) now, then check for new sales every few hours. */
function start() {
  retrainIfNewSales();
  setInterval(retrainIfNewSales, RETRAIN_EVERY_MS).unref();
}

// ---------- advice ----------
const taka = (n) => `৳${Math.round(n).toLocaleString('en-US')}`;

/**
 * input: { title, category (name), condition, usedMonths, price? }
 * -> { low, typical, high, confidence, factors, summary, verdict?, suggestedOffer? }
 */
async function estimate(input) {
  const m = await getModel();
  const p = priceModel.predict(m, input);
  const low = roundPrice(p.low);
  const high = Math.max(roundPrice(p.high), low);
  const typical = Math.min(Math.max(roundPrice(p.typical), low), high);

  const result = {
    assistant: ASSISTANT_NAME,
    low,
    typical,
    high,
    confidence: p.confidence,
    category: p.groupLabel,
    similarItems: p.similarItems,
    factors: p.factors,
    comparables: p.comparables, // the most similar items it learned from
    recognised: p.recognised,
    unrecognised: p.unrecognised,
    summary:
      p.confidence === 'low'
        ? `I have not seen many items like this yet, so treat this as a rough guide: around ${taka(typical)} (${taka(low)} - ${taka(high)}).`
        : p.confidence === 'medium'
        ? `Items like this usually sell for about ${taka(low)} - ${taka(high)} (typical ${taka(typical)}). I am not fully sure about this exact model, so compare with similar listings.`
        : `Items like this usually sell for ${taka(low)} - ${taka(high)} on campus. A typical price is about ${taka(typical)}.`,
  };

  const price = Number(input.price);
  if (price > 0) {
    let verdict;
    let advice;
    let suggestedOffer = null;
    if (price < low * 0.6) {
      verdict = 'suspicious';
      advice = `This is much cheaper than similar items. It could be a great deal - but check the item carefully before paying, and never pay outside WeReUse.`;
    } else if (price < low) {
      verdict = 'great_deal';
      advice = `${taka(price)} is below the usual range. That is a great deal if the item matches the description.`;
    } else if (price <= high) {
      verdict = 'fair';
      advice = `${taka(price)} is a fair price for this item.`;
      if (price > typical * 1.08) {
        suggestedOffer = roundPrice((typical + price) / 2);
        advice += ` You could still offer about ${taka(suggestedOffer)}.`;
      }
    } else {
      verdict = 'high';
      suggestedOffer = roundPrice(Math.max(typical, Math.min(high, price * 0.85)));
      advice = `${taka(price)} is above the usual range (${taka(low)} - ${taka(high)}). Try offering about ${taka(suggestedOffer)}.`;
    }
    Object.assign(result, { price, verdict, advice, suggestedOffer, differencePercent: Math.round(((price - typical) / typical) * 100) });
  }
  return result;
}

/** Model facts for the admin page */
async function status() {
  const m = await getModel();
  return {
    assistant: ASSISTANT_NAME,
    algorithm: m.algorithm,
    version: m.version,
    trainedAt: m.trainedAt,
    training: m.training || null,
    metrics: m.metrics,
    training_in_progress: Boolean(training),
  };
}

module.exports = { ASSISTANT_NAME, estimate, train, getModel, status, start, retrainIfNewSales, monthsOf, syntheticRows, DATA_FILE };
