const jwt = require('jsonwebtoken');
const { JWT_SECRET, SESSION_TIMEOUT_MINUTES, COOKIE_NAME, isProd } = require('../config/env');

const ALGORITHM = 'HS256';
const SESSION_MS = SESSION_TIMEOUT_MINUTES * 60 * 1000;

// type is "student" (collection users) or "admin" (collection admins).
// A login lasts SESSION_TIMEOUT_MINUTES; every active request renews it (see renewSession), so it only
// ends after that long WITHOUT activity.
const signToken = (accountId, type) =>
  jwt.sign({ id: String(accountId), type }, JWT_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: `${SESSION_TIMEOUT_MINUTES}m`,
  });

/** Checks the signature and the age: a token older than SESSION_TIMEOUT_MINUTES has ended, even one
 *  issued with a longer life (logins from before the timeout existed lasted 7 days). Throws like jwt.verify. */
function verifyToken(token) {
  const payload = jwt.verify(token, JWT_SECRET, { algorithms: [ALGORITHM] });
  if (!payload.iat || Date.now() / 1000 - payload.iat > SESSION_TIMEOUT_MINUTES * 60) {
    throw new jwt.TokenExpiredError('session timed out', new Date((payload.iat || 0) * 1000 + SESSION_MS));
  }
  return payload;
}

// httpOnly => JavaScript in the browser can never read the token (protects against XSS theft)
// sameSite=lax => the cookie is not sent on cross-site POSTs (protects against CSRF)
const cookieOptions = () => ({
  httpOnly: true,
  secure: isProd,
  sameSite: 'lax',
  path: '/',
});

const setAuthCookie = (res, token) =>
  res.cookie(COOKIE_NAME, token, {
    ...cookieOptions(),
    maxAge: SESSION_MS,
  });

const clearAuthCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOptions());

const RENEW_AFTER_SECONDS = 60; // at most one new cookie per minute
const QUIET_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Is this request something the person did (not a background refresh)? Changes always are; reads only
 *  when the app marks them with "X-User-Active: 1" (the person clicked or typed in the last minutes). */
const isActiveRequest = (req) => !QUIET_METHODS.has(req.method) || req.get('x-user-active') === '1';

/** Slides the session forward on activity: a fresh cookie, so the timeout counts from now. */
function renewSession(req, res, payload) {
  if (!payload || !req.cookies || !req.cookies[COOKIE_NAME]) return; // Bearer tokens (Postman) are not renewed
  if (!isActiveRequest(req)) return;
  if (Date.now() / 1000 - payload.iat < RENEW_AFTER_SECONDS) return;
  setAuthCookie(res, signToken(payload.id, payload.type));
}

// ---- admin login, step 2: the "ticket" proves that the password was right ----
// Signed with a DIFFERENT key than logins and without a `type`, so it can never be used as a login itself.
const TICKET_SECRET = `${JWT_SECRET}:admin-login-code`;
const TICKET_MINUTES = 15;

const signLoginTicket = (adminId, nonce) =>
  jwt.sign({ id: String(adminId), nonce, purpose: 'admin-login' }, TICKET_SECRET, { algorithm: ALGORITHM, expiresIn: `${TICKET_MINUTES}m` });

/** The ticket's { id, nonce }, or null when it is forged, for something else, or older than 15 minutes. */
function verifyLoginTicket(ticket) {
  try {
    const p = jwt.verify(String(ticket), TICKET_SECRET, { algorithms: [ALGORITHM] });
    return p.purpose === 'admin-login' && p.id && p.nonce ? { id: p.id, nonce: p.nonce } : null;
  } catch {
    return null;
  }
}

module.exports = { signToken, verifyToken, setAuthCookie, clearAuthCookie, renewSession, signLoginTicket, verifyLoginTicket, SESSION_TIMEOUT_MINUTES };
