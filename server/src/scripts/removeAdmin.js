/**
 * Removes an admin from the whole system - the same clean-up as the "Remove admin" button
 * (utils/accountCleanup.js removeAdminCompletely). Never removes the last active admin.
 *
 *   npm run admin:remove -- someone@example.com                   shows what would happen (changes nothing)
 *   npm run admin:remove -- someone@example.com --yes             deletes the account completely
 *   npm run admin:remove -- someone@example.com --student --yes   removes the admin role; they stay as a student
 *
 * Uses the database in server/.env (MONGODB_URI). The removal is written to the audit log.
 */
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Admin = require('../models/Admin');
const User = require('../models/User');
const AdminChat = require('../models/AdminChat');
const AdminActionLog = require('../models/AdminActionLog');
const { removeAdminCompletely, demoteAdminToStudent } = require('../utils/accountCleanup');

async function main() {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  const confirmed = process.argv.includes('--yes');
  const keepAsStudent = process.argv.includes('--student');
  if (!email || email.startsWith('--')) {
    console.error('Usage: npm run admin:remove -- <admin email> [--yes]');
    process.exitCode = 1;
    return;
  }
  await connectDB();
  try {
    const admin = await Admin.findOne({ email }).select('+passwordHash');
    if (!admin) {
      console.error(`No admin with the e-mail ${email}.`);
      process.exitCode = 1;
      return;
    }
    const staff = await User.findOne({ staffOf: admin._id }).select('_id').lean();
    console.log(`Admin: ${admin.name} <${admin.email}> (${admin.status})`);
    console.log(`  will be: ${keepAsStudent ? 'made a regular student (keeps items, chats, wallet and login)' : 'DELETED completely'}`);
    console.log(`  marketplace account: ${staff ? (keepAsStudent ? 'yes (becomes their student account)' : 'yes (deleted with it)') : 'none'}`);
    console.log(`  admin chats: ${await AdminChat.countDocuments({ members: admin._id })}`);
    console.log(`  other active admins: ${await Admin.countDocuments({ _id: { $ne: admin._id }, status: 'active' })}`);
    if (!confirmed) {
      console.log('\nNothing was changed. Run again with --yes to do it.');
      return;
    }
    const removed = keepAsStudent ? await demoteAdminToStudent(admin) : await removeAdminCompletely(admin);
    if (!removed) throw new Error('The admin could not be removed (already gone?).');
    await AdminActionLog.create({
      automatic: true,
      actionType: keepAsStudent ? 'demote_admin' : 'remove_admin',
      targetType: 'admin',
      targetId: admin._id,
      details: `${removed.name} (${removed.email}) - ${keepAsStudent ? 'made a student' : 'removed'} with the admin:remove command`,
    });
    console.log(`\n${keepAsStudent ? 'Made a student' : 'Removed'}: ${removed.name} <${removed.email}>.`);
  } catch (err) {
    console.error(`\nRemoving the admin failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) main();
