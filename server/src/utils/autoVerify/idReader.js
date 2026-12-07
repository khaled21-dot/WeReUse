'use strict';
/**
 * Reads the text printed on an ID card photo (OCR) with tesseract.js: free, runs on this server, and
 * the photo never leaves it. The first run downloads the English language data once (about 10 MB) and
 * keeps it in server/storage/ocr-cache.
 *
 * The package is loaded only when the first card is read, so the server still starts without it.
 * To use a different reader (or a fake in tests) call setReader(async (buffer) => ({ text, confidence })).
 */
const fs = require('fs');
const path = require('path');
const { STORAGE_DIR, AUTO_VERIFY_OCR_TIMEOUT_SECONDS } = require('../../config/env');

let custom = null;
let workerPromise = null;

const setReader = (fn) => {
  custom = fn;
};

function notInstalled() {
  const err = new Error('tesseract.js is not installed. Run  npm install tesseract.js  in the server folder.');
  err.appCode = 'OCR_NOT_INSTALLED';
  return err;
}

/** Is the OCR package available? (used for a start-up hint) */
function ocrInstalled() {
  try {
    require.resolve('tesseract.js');
    return true;
  } catch {
    return false;
  }
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      let tesseract;
      try {
        tesseract = require('tesseract.js');
      } catch {
        throw notInstalled();
      }
      const cachePath = path.join(STORAGE_DIR, 'ocr-cache');
      fs.mkdirSync(cachePath, { recursive: true });
      return tesseract.createWorker('eng', 1, { cachePath });
    })();
    workerPromise.catch(() => {
      workerPromise = null; // try again with the next card
    });
  }
  return workerPromise;
}

async function shutdownReader() {
  const pending = workerPromise;
  workerPromise = null;
  if (!pending) return;
  const worker = await pending.catch(() => null);
  if (worker) await worker.terminate().catch(() => {});
}

// ---------- photo orientation ----------
// Phone photos of an ID card are often sideways or upside down, and Tesseract cannot read rotated text
// (it only reads text that runs left to right). Tesseract.js turns the image by the EXIF "Orientation"
// value it finds in the first bytes of a JPEG, but only in big-endian ("MM") EXIF - most Android phones
// write little-endian ("II") EXIF, which it ignores. So for a JPEG we put our own small big-endian EXIF
// block at the very start of the file and let Tesseract do the rotation. No image library is needed.
//   1 = as is, 8 = turn 90° anticlockwise, 6 = turn 90° clockwise, 3 = turn 180°
const ORIENTATIONS = [1, 8, 6, 3];
const isJpeg = (buf) => Buffer.isBuffer(buf) && buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8;

/** The EXIF orientation Tesseract itself would use for this JPEG (1 when none). */
function exifOrientation(buf) {
  const head = Array.from(buf.subarray(0, 500)).join(' ');
  return parseInt((head.match(/1 18 0 3 0 0 0 1 0 (\d)/) || [])[1], 10) || 1;
}

/** The same JPEG with an EXIF block that tells Tesseract to turn it (see above). */
function withOrientation(buf, orientation) {
  // TIFF header (big-endian) + 1 IFD entry: tag 0x0112 Orientation, type SHORT, count 1, value
  const tiff = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const length = body.length + 2;
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, length >> 8, length & 0xff]), body]);
  return Buffer.concat([buf.subarray(0, 2), app1, buf.subarray(2)]);
}

/**
 * The ways to read one card, most promising first. With sharp: cleaned-up photo, a digits-only pass for
 * the registration number, black-and-white, then the photo turned 90 / 270 / 180 degrees. Without sharp
 * (or with a test reader): the old EXIF trick for JPEGs.
 */
function readPlan(buffer) {
  if (custom) return [{}];
  if (getSharp()) {
    return [
      { variant: 'clean' },
      { variant: 'clean', digitsOnly: true },
      { variant: 'bw' },
      ...[90, 270, 180].flatMap((rotate) => [{ variant: 'clean', rotate }, { variant: 'clean', rotate, digitsOnly: true }]),
    ];
  }
  return orientationsFor(buffer).map((orientation) => ({ orientation }));
}

/**
 * Which ways to read the photo, most likely first. The first entry (null) is the photo as uploaded;
 * the others only exist for JPEGs read by the real OCR engine.
 */
function orientationsFor(buffer) {
  if (custom || !isJpeg(buffer)) return [null];
  const own = exifOrientation(buffer);
  return [null, ...ORIENTATIONS.filter((o) => o !== own)];
}

// ---------- cleaning the photo up before reading it ----------
// Phone photos of a card are small, tilted, unevenly lit and colourful; OCR wants large, sharp, black on
// white text. sharp does this in a few milliseconds:
//   "clean"  EXIF rotation, greyscale, stretched contrast, at least 1800 px wide, sharpened
//   "bw"     the same, then pure black and white (helps with coloured / patterned card backgrounds)
let sharpLib;
const getSharp = () => {
  if (sharpLib === undefined) {
    try {
      sharpLib = require('sharp');
      sharpLib.cache(false);
    } catch {
      sharpLib = null; // without sharp the photo is read as uploaded
    }
  }
  return sharpLib;
};

/**
 * The photo prepared for OCR. variant: "clean" | "bw" ; rotate: 0 / 90 / 180 / 270 (after EXIF).
 * Returns the original buffer when sharp is not available.
 */
async function prepare(buffer, { variant = 'clean', rotate = 0 } = {}) {
  const sharp = getSharp();
  if (!sharp) return buffer;
  try {
    let img = sharp(await sharp(buffer).rotate().toBuffer());
    if (rotate) img = sharp(await img.rotate(rotate).toBuffer());
    const { width = 0 } = await img.metadata();
    img = img.greyscale().normalise();
    if (width && width < 1800) img = img.resize({ width: 1800, kernel: 'lanczos3' });
    else if (width > 2600) img = img.resize({ width: 2600 });
    img = img.sharpen({ sigma: 1 });
    if (variant === 'bw') img = img.threshold(150);
    return await img.png().toBuffer();
  } catch {
    return buffer; // not an image sharp understands: let OCR try the original
  }
}

/**
 * @param {Buffer} buffer
 * @param {{orientation?: number|null, variant?: string, rotate?: number, digitsOnly?: boolean}} [options]
 *   orientation: an EXIF orientation (only when sharp is not installed - see orientationsFor())
 *   variant / rotate: how to prepare the photo (see prepare()); digitsOnly: read only 0-9 and "-" (finds the
 *   registration number even where letters would be misread as digits)
 * @returns {Promise<{text: string, confidence: number}>}
 */
async function readIdCard(buffer, { orientation = null, variant = null, rotate = 0, digitsOnly = false } = {}) {
  if (custom) return custom(buffer, { variant, rotate, digitsOnly });
  let image = buffer;
  if (variant) image = await prepare(buffer, { variant, rotate });
  else if (orientation && isJpeg(buffer)) image = withOrientation(buffer, orientation);

  const worker = await getWorker();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Reading the ID card took too long.')), AUTO_VERIFY_OCR_TIMEOUT_SECONDS * 1000);
  });
  try {
    await worker.setParameters({ tessedit_char_whitelist: digitsOnly ? '0123456789-/' : '' });
    const result = await Promise.race([worker.recognize(image), timeout]);
    return { text: result.data.text || '', confidence: Number(result.data.confidence) || 0 };
  } catch (err) {
    if (/too long/.test(err.message)) await shutdownReader(); // the worker may be stuck: start a fresh one next time
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- the barcode ----------
// DIU cards carry a barcode (Code 128 on new cards: the registration number, e.g. "241-35-500"; Code 39 on
// older ones: the long student ID). zxing-wasm reads it from the photo, trying all four rotations.
let barcodeCustom = null;
const setBarcodeReader = (fn) => {
  barcodeCustom = fn;
};
let zxing = null;

/** { text, format } or null */
async function readBarcode(buffer) {
  if (barcodeCustom) return barcodeCustom(buffer);
  if (custom) return null; // tests with a fake OCR reader and no fake barcode reader
  const sharp = getSharp();
  if (!sharp) return null;
  try {
    if (!zxing) zxing = await import('zxing-wasm/reader');
    const upright = await sharp(buffer).rotate().toBuffer();
    for (const rotate of [0, 90, 270, 180]) {
      const { data, info } = await sharp(upright).rotate(rotate).resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const found = await zxing.readBarcodes(
        { data: new Uint8ClampedArray(data), width: info.width, height: info.height, colorSpace: 'srgb' },
        { formats: ['Code128', 'Code39', 'Code93', 'Codabar', 'ITF', 'EAN13', 'QRCode'], tryHarder: true, maxNumberOfSymbols: 2 }
      );
      const ok = found.find((r) => r.isValid && r.text);
      if (ok) return { text: ok.text, format: ok.format };
    }
  } catch (err) {
    console.error('Barcode reading failed:', err.message);
  }
  return null;
}

module.exports = { readIdCard, readPlan, readBarcode, setBarcodeReader, prepare, orientationsFor, withOrientation, setReader, shutdownReader, ocrInstalled };