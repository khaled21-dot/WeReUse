const path = require('path');

// Loads server/.env (dotenv never overrides variables that are already set,
// which is what lets the test-suite point at a separate database).
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';

const int = (name, fallback) => {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) ? n : fallback;
};

const bool = (name, fallback = false) => {
  const v = String(process.env[name] ?? '').trim().toLowerCase();
  return v ? ['1', 'true', 'yes', 'on'].includes(v) : fallback;
};
const decimal = (name, fallback, min, max) => {
  const n = parseFloat(process.env[name]);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const list = (name) =>
  String(process.env[name] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
// Optional: a regular expression the registration number (letters and digits only, e.g. 24135032) must match
const regPattern = (() => {
  const raw = String(process.env.UNIVERSITY_REG_PATTERN || '').trim();
  if (!raw) return null;
  try {
    return new RegExp(raw);
  } catch {
    throw new Error('UNIVERSITY_REG_PATTERN in server/.env is not a valid regular expression.');
  }
})();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  throw new Error(
    'JWT_SECRET is missing or too short (min 16 characters). ' +
      'Copy server/.env.example to server/.env and set a long random JWT_SECRET.'
  );
}
if (isProd && JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production.');
}
if (isProd && JWT_SECRET.toLowerCase().includes('change-me')) {
  throw new Error('Refusing to start in production with the placeholder JWT_SECRET.');
}

const serverRoot = path.resolve(__dirname, '../..');

module.exports = Object.freeze({
  NODE_ENV,
  isProd,
  isTest,
  PORT: int('PORT', 5050),
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/wereuse',
  JWT_SECRET,
  // A login ends after this many minutes without activity (clicks, typing, saving...). Background refreshes
  // (notifications, unread counts) do not count, so an unattended browser is logged out on time.
  SESSION_TIMEOUT_MINUTES: Math.min(24 * 60, Math.max(5, int('SESSION_TIMEOUT_MINUTES', 30))),
  // Admins confirm every login with a 6-digit code e-mailed to their address (after the right password)
  ADMIN_LOGIN_EMAIL_CODE: bool('ADMIN_LOGIN_EMAIL_CODE', true),
  COOKIE_NAME: process.env.COOKIE_NAME || 'wereuse_token',
  CLIENT_URLS: (process.env.CLIENT_URL || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  BCRYPT_ROUNDS: isTest ? 4 : int('BCRYPT_ROUNDS', 12),
  // E-mail (verification codes). Leave SMTP_HOST empty in development: the code is then printed in this
  // terminal instead of being e-mailed.
  SMTP_HOST: (process.env.SMTP_HOST || '').trim(),
  // Send through a Gmail account with a Google Apps Script web app (HTTPS, so it works where SMTP is blocked).
  // The e-mail then really comes from that Gmail address, with its profile photo. See server/gmail-relay/.
  GMAIL_SCRIPT_URL: (process.env.GMAIL_SCRIPT_URL || '').trim(),
  GMAIL_SCRIPT_SECRET: (process.env.GMAIL_SCRIPT_SECRET || '').trim(),
  // Brevo HTTPS e-mail API key. When set it is used instead of SMTP (some hosts, e.g. Render free, block SMTP)
  BREVO_API_KEY: (process.env.BREVO_API_KEY || '').trim(),
  SMTP_PORT: int('SMTP_PORT', 587),
  SMTP_SECURE: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true', // true for port 465
  SMTP_USER: (process.env.SMTP_USER || '').trim(),
  // Gmail shows app passwords in groups of four letters with spaces; the spaces are not part of it
  SMTP_PASS: /gmail/i.test(process.env.SMTP_HOST || '') ? (process.env.SMTP_PASS || '').replace(/\s+/g, '') : process.env.SMTP_PASS || '',
  MAIL_FROM: (process.env.MAIL_FROM || 'WeReUse <no-reply@wereuse.local>').trim(),
  EMAIL_CODE_TTL_MINUTES: int('EMAIL_CODE_TTL_MINUTES', 10),
  PENDING_REGISTRATION_TTL_MINUTES: int('PENDING_REGISTRATION_TTL_MINUTES', 60),
  MAX_UPLOAD_MB: int('MAX_UPLOAD_MB', 5),
  // ---- Demo payments ----
  // DEMO taka every new student account starts with (0 = admins top wallets up by hand)
  DEMO_STARTING_BALANCE: Math.max(0, int('DEMO_STARTING_BALANCE', 1000)),
  // ---- Automatic ID-card verification (replaces the manual admin check) ----
  AUTO_VERIFY: bool('AUTO_VERIFY', false),
  // What to do when the card is not clearly right or wrong: "review" = an admin decides, "reject" = ask the student to try again
  AUTO_VERIFY_ON_UNCERTAIN: String(process.env.AUTO_VERIFY_ON_UNCERTAIN || 'review').trim().toLowerCase() === 'reject' ? 'reject' : 'review',
  AUTO_VERIFY_MIN_NAME_SCORE: decimal('AUTO_VERIFY_MIN_NAME_SCORE', 0.75, 0.3, 1),
  // After this many automatic checks of the same student, an admin decides (stops people trying again and again)
  AUTO_VERIFY_MAX_ATTEMPTS: Math.max(1, int('AUTO_VERIFY_MAX_ATTEMPTS', 3)),
  AUTO_VERIFY_OCR_TIMEOUT_SECONDS: Math.max(10, int('AUTO_VERIFY_OCR_TIMEOUT_SECONDS', 90)),
  UNIVERSITY_KEYWORDS: list('UNIVERSITY_KEYWORDS'), // words that identify the university on the card, e.g. daffodil
  // true = the keyword must be read for an automatic approval (strict). Default false: OCR often cannot read
  // the stylised logo, which used to send every correct card to an admin.
  AUTO_VERIFY_REQUIRE_UNIVERSITY: bool('AUTO_VERIFY_REQUIRE_UNIVERSITY', false),
  UNIVERSITY_REG_PATTERN: regPattern,
  // Where uploaded images are kept: "disk" (server/storage) or "mongo" (inside the database, for hosts whose
  // disk is wiped on restart, such as Render's free plan)
  // (tests always use the disk, whatever server/.env says, so they never depend on a developer's settings)
  FILE_STORAGE: !isTest && String(process.env.FILE_STORAGE || 'disk').trim().toLowerCase() === 'mongo' ? 'mongo' : 'disk',
  // Behind a proxy/load balancer (Render): how many proxy hops to trust for the visitor's IP. At most 1: the
  // server is also reachable directly (onrender.com), and trusting 2 hops would let a visitor put a fake IP in
  // X-Forwarded-For and slip past every rate limit (e-mail codes, logins, sign-ups).
  TRUST_PROXY: Math.min(1, Math.max(0, int('TRUST_PROXY', 0))),
  // Shared with the website's Vercel middleware (client/middleware.js), which sends the visitor's real IP
  // with this key. Without it every visitor coming through the website looks like Vercel's own address, so
  // the per-IP rate limits would be shared by everybody. Empty = not used.
  PROXY_SHARED_SECRET: (process.env.PROXY_SHARED_SECRET || '').trim(),
  // Map place search (OpenStreetMap Nominatim, or a compatible server)
  GEOCODER_URL: (process.env.GEOCODER_URL || 'https://nominatim.openstreetmap.org').trim(),
  // Also serve the built React app (client/dist) from this server
  SERVE_CLIENT: bool('SERVE_CLIENT', false),
  // Private folder for ID card images. It is NOT served statically.
  STORAGE_DIR: process.env.STORAGE_DIR
    ? path.resolve(serverRoot, process.env.STORAGE_DIR)
    : path.join(serverRoot, 'storage'),
});