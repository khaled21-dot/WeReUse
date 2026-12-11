/**
 * WeReUse AI Assistant - build the training data and train / evaluate the price model from the command line.
 *
 *   npm run ai:dataset    write a fresh generated dataset to src/ai/data/training-data.json
 *   npm run ai:train      train on the dataset (+ real WeReUse sales when MongoDB is reachable) and print accuracy
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const fs = require('fs');
const { generateDataset } = require('../ai/generateDataset');

async function main() {
  const cmd = process.argv[2] || 'train';

  if (cmd === 'dataset') {
    const { DATA_FILE } = require('../ai/assistant');
    const count = Number(process.argv[3]) || 12000;
    const rows = generateDataset(count);
    fs.mkdirSync(require('path').dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, `${JSON.stringify(rows, null, 0).replace(/},{/g, '},\n{')}\n`);
    console.log(`Wrote ${rows.length} training rows to ${DATA_FILE}`);
    return;
  }

  let connected = false;
  if (!process.argv.includes('--no-db')) {
    try {
      const mongoose = require('mongoose');
      await mongoose.connect(require('../config/env').MONGODB_URI, { serverSelectionTimeoutMS: 6000 });
      connected = true;
    } catch (err) {
      console.warn(`MongoDB not reachable (${err.message}) - training on the generated data only.`);
    }
  }
  const assistant = require('../ai/assistant');
  const model = await assistant.train('command line', { includeRealSales: connected });
  const h = model.metrics.holdout;
  console.log(`\nWeReUse AI Assistant price model trained (${model.algorithm})`);
  console.log(`  rows: ${model.training.syntheticRows} generated + ${model.training.realSales} real sales, ${model.metrics.vocabulary} known words`);
  console.log(`  held-out accuracy: R² ${h.r2.toFixed(3)} (log price), average error ${(h.mape * 100).toFixed(1)}% (৳${h.mae}),`);
  console.log(`                     ${(h.rangeCoverage * 100).toFixed(0)}% of real prices fall inside the suggested fair range`);
  console.log(`  ridge regression alone would be off by ${(model.metrics.ridgeOnlyHoldout.mape * 100).toFixed(1)}% on average`);
  if (connected) await require('mongoose').disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
