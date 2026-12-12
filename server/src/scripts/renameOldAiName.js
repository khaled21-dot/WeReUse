/**
 * One-time clean-up: texts saved before the rename still say "ReUse AI" (for example the notification
 * "…approved automatically by ReUse AI."). This renames it to the current name, "WeReUse AI Assistant",
 * in every saved text: notifications, ID check summaries, admin logs, support and complaint messages…
 *
 *   npm run ai:rename-old-name            shows what would change (changes nothing)
 *   npm run ai:rename-old-name -- --yes   saves the changes
 *
 * Uses the database in server/.env (MONGODB_URI). Only text that contains the old name changes; stored
 * files (photos, ID cards) and encrypted chat messages are never touched.
 */
const mongoose = require('mongoose');
const connectDB = require('../config/db');

// "ReUse AI" or "ReUse AI Assistant", but not when it is already "WeReUse AI…"
const OLD_NAME = /(^|[^Ee])ReUse AI(?: Assistant)?/g;
const HAS_OLD_NAME = /(^|[^Ee])ReUse AI/;
const rename = (text) => text.replace(OLD_NAME, '$1WeReUse AI Assistant');

// collections that only hold files or encrypted data: nothing readable to rename there
const SKIP = /file|chunk|storedfile|e2ee|key|session/i;

/** every string field (nested too) that contains the old name -> { 'a.b.0.c': newText } */
function changesIn(value, path = '', out = {}) {
  if (typeof value === 'string') {
    if (HAS_OLD_NAME.test(value)) out[path] = rename(value);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => changesIn(v, path ? `${path}.${i}` : String(i), out));
  } else if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value) && !value._bsontype) {
    for (const [k, v] of Object.entries(value)) if (k !== '_id') changesIn(v, path ? `${path}.${k}` : k, out);
  }
  return out;
}

async function main() {
  const confirmed = process.argv.includes('--yes');
  await connectDB();
  try {
    const collections = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name).filter((n) => !SKIP.test(n) && !n.startsWith('system.'));
    let total = 0;
    for (const name of collections) {
      const col = mongoose.connection.db.collection(name);
      const ops = [];
      for await (const doc of col.find({})) {
        const set = changesIn(doc);
        if (Object.keys(set).length) ops.push({ _id: doc._id, set });
      }
      if (!ops.length) continue;
      total += ops.length;
      console.log(`${name}: ${ops.length} document(s)`);
      for (const { set } of ops.slice(0, 3)) for (const [field, text] of Object.entries(set)) console.log(`  ${field}: ${text.slice(0, 140)}`);
      if (confirmed) {
        const res = await col.bulkWrite(ops.map((o) => ({ updateOne: { filter: { _id: o._id }, update: { $set: o.set } } })));
        console.log(`  updated ${res.modifiedCount}`);
      }
    }
    console.log(total ? (confirmed ? `\nDone: ${total} document(s) renamed.` : `\n${total} document(s) would change. Nothing changed. Run again with --yes to save.`) : 'Nothing has the old name.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
