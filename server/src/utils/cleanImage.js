/**
 * Every uploaded photo (ID cards, item photos, profile photos) goes through here before it is stored.
 *
 * 1. The first bytes must say JPG or PNG (utils/imageType.js) - quick, and it never trusts the file name
 *    or the Content-Type the browser sent.
 * 2. The WHOLE file is decoded with sharp. A file that only starts like a photo (for example a JPG header
 *    followed by HTML or a program) does not decode and is refused.
 * 3. A fresh copy is written from the decoded pixels. Anything hidden in or after the image is gone, and so
 *    is the metadata (EXIF): phone photos no longer carry the GPS location where they were taken. The
 *    picture is turned upright first, as the camera recorded it.
 *
 * Returns { buffer, ext } ("jpg" | "png") for a real photo, or null.
 */
const sharp = require('sharp');
const { detectImageType } = require('./imageType');

const MAX_PIXELS = 50 * 1000 * 1000; // about 8,000 x 6,000: larger "images" are refused (decompression bombs)
const OPTIONS = { failOn: 'error', limitInputPixels: MAX_PIXELS };

async function cleanImage(buffer) {
  const ext = detectImageType(buffer);
  if (!ext) return null;
  try {
    const meta = await sharp(buffer, OPTIONS).metadata();
    if (meta.format !== (ext === 'jpg' ? 'jpeg' : 'png')) return null;
    if (!meta.width || !meta.height) return null;
    const image = sharp(buffer, OPTIONS).rotate(); // upright, as the camera's orientation tag says
    // standard (libjpeg-turbo) encoding: about 25x faster than mozjpeg for a 12 MP phone photo
    const out = ext === 'png' ? await image.png().toBuffer() : await image.jpeg({ quality: 90 }).toBuffer();
    return { buffer: out, ext };
  } catch {
    return null; // not a decodable image
  }
}

/**
 * Cleans several uploaded files (multer's req.files) in place: each file's buffer is replaced by the clean
 * copy. Returns false (and changes nothing) if any of them is not a real photo.
 */
async function cleanUploadedFiles(files = []) {
  const cleaned = await Promise.all(files.map((f) => cleanImage(f.buffer)));
  if (cleaned.some((c) => !c)) return false;
  cleaned.forEach((c, i) => {
    files[i].buffer = c.buffer;
    files[i].size = c.buffer.length;
  });
  return true;
}

module.exports = { cleanImage, cleanUploadedFiles };
