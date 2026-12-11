/**
 * One-time clean-up: the automatic ID check no longer looks for the university name, so this removes the old
 * "university found / not found" part from saved ID check summaries (the "WeReUse AI Assistant ID check" box
 * admins see) and the stored autoVerification.checks.university value. It also renames the old "ReUse AI" in
 * those summaries to the assistant's current name, "WeReUse AI Assistant".
 *
 *   npm run autoverify:remove-university            shows what would change (changes nothing)
 *   npm run autoverify:remove-university -- --yes   saves the changes
 *
 * Uses the database in server/.env (MONGODB_URI). Decisions and confidence scores are not changed.
 */
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

// ", university not found" (current summaries) and "; university name: found" (older ones)
const UNIVERSITY_PART = /[;,] university(?: name:)? (?:not )?found/gi;

const cleanSummary = (summary) =>
  String(summary || '')
    .replace(UNIVERSITY_PART, '')
    .replace(/(^|[^e])ReUse AI(?! Assistant)/g, '$1WeReUse AI Assistant')
    .slice(0, 300); // the field's maximum length

async function main() {
  const confirmed = process.argv.includes('--yes');
  await connectDB();
  try {
    const users = await User.collection
      .find(
        { $or: [{ 'autoVerification.summary': { $regex: '[Uu]niversity|(^|[^e])ReUse AI' } }, { 'autoVerification.checks.university': { $exists: true } }] },
        { projection: { email: 1, 'autoVerification.summary': 1 } }
      )
      .toArray();

    console.log(`${users.length} student(s) with the university check or the old "ReUse AI" name in their saved ID check.`);
    for (const u of users.slice(0, 5)) {
      const before = (u.autoVerification && u.autoVerification.summary) || '';
      console.log(`- ${before}\n  -> ${cleanSummary(before)}`);
    }
    if (users.length > 5) console.log(`  ... and ${users.length - 5} more`);

    if (!confirmed) {
      console.log('\nNothing changed. Run again with --yes to save.');
      return;
    }
    if (users.length) {
      const ops = users.map((u) => ({
        updateOne: {
          filter: { _id: u._id },
          update: {
            $set: { 'autoVerification.summary': cleanSummary(u.autoVerification && u.autoVerification.summary) },
            $unset: { 'autoVerification.checks.university': '' },
          },
        },
      }));
      const res = await User.collection.bulkWrite(ops);
      console.log(`\nUpdated ${res.modifiedCount} student(s).`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = { cleanSummary };
