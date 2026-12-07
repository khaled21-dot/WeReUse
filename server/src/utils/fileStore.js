/**
 * Private storage for uploaded images: university ID cards, product photos and profile photos.
 * None of them is a static folder - they are only served through authenticated API routes.
 *
 * Two drivers (FILE_STORAGE in server/.env):
 *   disk  (default) - files in server/storage/{id-cards,listings,avatars}
 *   mongo           - files inside MongoDB (GridFS bucket "uploads"). Use this on hosts whose disk is
 *                     wiped on every restart/deploy (Render, Railway, Heroku free tiers).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { STORAGE_DIR, FILE_STORAGE } = require('../config/env');

const useDb = FILE_STORAGE === 'mongo';

const ID_DIR = path.join(STORAGE_DIR, 'id-cards');
const LISTING_DIR = path.join(STORAGE_DIR, 'listings');
const AVATAR_DIR = path.join(STORAGE_DIR, 'avatars');
const DIRS = { 'id-cards': ID_DIR, listings: LISTING_DIR, avatars: AVATAR_DIR };
const KINDS = Object.keys(DIRS);
if (!useDb) Object.values(DIRS).forEach((dir) => fs.mkdirSync(dir, { recursive: true, mode: 0o700 }));

const dbReady = () => mongoose.connection.readyState === 1 && mongoose.connection.db;

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });
const dbName = (kind, filename) => `${kind}/${path.basename(filename)}`;

async function put(kind, buffer, ext) {
  const filename = `${crypto.randomUUID()}.${ext}`;
  if (useDb) {
    await new Promise((resolve, reject) => {
      bucket().openUploadStream(dbName(kind, filename), { metadata: { kind } }).on('error', reject).on('finish', resolve).end(buffer);
    });
  } else {
    await fs.promises.writeFile(path.join(DIRS[kind], filename), buffer, { mode: 0o600, flag: 'wx' });
  }
  return filename;
}

async function removeFromDb(kind, filename) {
  if (!dbReady()) return;
  const files = await bucket().find({ filename: dbName(kind, filename) }).toArray();
  await Promise.all(files.map((f) => bucket().delete(f._id)));
}
async function removeFromDisk(kind, filename) {
  try {
    await fs.promises.unlink(path.join(DIRS[kind], path.basename(filename)));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

/** Deletes a file wherever it is (database and/or disk): files may exist in either after a driver change. */
async function remove(kind, filename, what) {
  if (!filename) return;
  try {
    await Promise.all([removeFromDb(kind, filename), removeFromDisk(kind, filename)]);
  } catch (err) {
    console.error(`Could not delete ${what}:`, err.message);
  }
}

async function readFromDb(kind, filename) {
  if (!dbReady()) return null;
  const chunks = [];
  try {
    for await (const chunk of bucket().openDownloadStreamByName(dbName(kind, filename))) chunks.push(chunk);
  } catch (err) {
    if (err.code === 'ENOENT' || /FileNotFound/i.test(err.message)) return null;
    throw err;
  }
  return Buffer.concat(chunks);
}
async function readFromDisk(kind, filename) {
  try {
    return await fs.promises.readFile(path.join(DIRS[kind], path.basename(filename)));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * The stored file as a Buffer, or null when it does not exist. Looks in the configured place first and
 * then in the other one, so files saved before a FILE_STORAGE change (or by another copy of the server
 * that shares the database) are still found.
 */
async function readStoredFile(kind, filename) {
  if (!filename) return null;
  const order = useDb ? [readFromDb, readFromDisk] : [readFromDisk, readFromDb];
  for (const read of order) {
    const found = await read(kind, filename);
    if (found) return found;
  }
  return null;
}

/** Copies every file from server/storage into the database (see scripts/migrateUploads.js). */
async function copyDiskToDb({ log = () => {} } = {}) {
  const result = { copied: 0, skipped: 0 };
  for (const kind of KINDS) {
    let names = [];
    try {
      names = await fs.promises.readdir(DIRS[kind]);
    } catch {
      continue; // folder does not exist
    }
    for (const filename of names.filter((n) => /\.(jpe?g|png)$/i.test(n))) {
      if (await bucket().find({ filename: dbName(kind, filename) }).hasNext()) {
        result.skipped += 1;
        continue;
      }
      const buffer = await fs.promises.readFile(path.join(DIRS[kind], filename));
      await new Promise((resolve, reject) => {
        bucket().openUploadStream(dbName(kind, filename), { metadata: { kind } }).on('error', reject).on('finish', resolve).end(buffer);
      });
      result.copied += 1;
      log(`  copied ${kind}/${filename}`);
    }
  }
  return result;
}

/** Sends a stored image (authorisation must already be checked by the caller). */
async function sendStoredFile(res, next, kind, filename, { cacheControl, notFound }) {
  try {
    const buffer = await readStoredFile(kind, filename);
    if (!buffer) return next(notFound());
    res.set({
      'Content-Type': String(filename).toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    });
    return res.end(buffer);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  ID_DIR,
  LISTING_DIR,
  AVATAR_DIR,
  readStoredFile,
  sendStoredFile,
  saveIdCard: (buffer, ext) => put('id-cards', buffer, ext),
  deleteIdCard: (filename) => remove('id-cards', filename, 'ID card file'),
  saveListingImage: (buffer, ext) => put('listings', buffer, ext),
  deleteListingImages: (filenames = []) => Promise.all(filenames.map((f) => remove('listings', f, 'listing image'))),
  saveAvatar: (buffer, ext) => put('avatars', buffer, ext),
  deleteAvatar: (filename) => remove('avatars', filename, 'profile photo'),
  copyDiskToDb,
};
