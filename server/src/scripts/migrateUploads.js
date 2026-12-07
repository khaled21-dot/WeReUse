/**
 * Copies the uploaded images in server/storage (ID cards, product photos, profile photos)
 * into MongoDB, so every copy of the server that uses this database (your computer, Render) can show them.
 * Safe to run more than once: files that are already in the database are skipped.
 *
 *   npm run storage:migrate
 */
const connectDB = require('../config/db');
const mongoose = require('mongoose');
const { copyDiskToDb } = require('../utils/fileStore');

(async () => {
  await connectDB();
  console.log('Copying uploaded images from server/storage into MongoDB...');
  const { copied, skipped } = await copyDiskToDb({ log: console.log });
  console.log(`Done: ${copied} copied, ${skipped} already in the database.`);
  console.log('Set FILE_STORAGE=mongo in server/.env so new uploads go to the database too.');
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error('Migration failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
