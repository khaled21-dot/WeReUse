const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken, renewSession } = require('../utils/token');
const { COOKIE_NAME, SESSION_TIMEOUT_MINUTES } = require('../config/env');
const User = require('../models/User');
const Admin = require('../models/Admin');
const { refreshSuspension, blockedProblem } = require('../utils/moderation');
const { staffAccountFor } = require('../utils/staffAccount');

const PASSWORD_CHANGE_ROUTES = [
  { method: 'GET', path: /^\/api\/auth\/me$/ },
  { method: 'POST', path: /^\/api\/profile\/password$/ },
  { method: 'GET', path: /^\/api\/e2ee\/keys$/ }, // re-wrapping the chat keys during the change
  { method: 'GET', path: /^\/api\/profile\/avatars\/[^/]+$/ },
];

// The token says which collection the account lives in.
const MODEL_BY_TYPE = { student: User, admin: Admin };

function readToken(req) {
  if (req.cookies && req.cookies[COOKIE_NAME]) return req.cookies[COOKIE_NAME];
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim(); // handy for Postman
  return null;
}

/** Requires a valid login. Loads the CURRENT account (student or admin) from the database on
 *  every request, so a suspension or a verification decision takes effect immediately.
 *  req.user is either a User document (role "student") or an Admin document (role "admin"). */
const protect = asyncHandler(async (req, res, next) => {
  const token = readToken(req);
  if (!token) throw new AppError('Please log in to continue.', 401, { code: 'NOT_AUTHENTICATED' });

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    throw new AppError(`You were logged out after ${SESSION_TIMEOUT_MINUTES} minutes without activity. Please log in again.`, 401, { code: 'SESSION_EXPIRED' });
  }

  const Model = MODEL_BY_TYPE[payload.type];
  if (!Model) {
    // e.g. a token issued before admins got their own collection
    throw new AppError('Your session is out of date. Please log in again.', 401, { code: 'SESSION_EXPIRED' });
  }

  const account = await Model.findById(payload.id);
  if (!account) throw new AppError('Your session is no longer valid. Please log in again.', 401, { code: 'NOT_AUTHENTICATED' });

  if (payload.type === 'student') await refreshSuspension(account); // a temporary block that has ended
  if (account.status !== 'active') {
    const { message, code } = blockedProblem(account);
    throw new AppError(message, 403, { code });
  }

  // Changing the password logs out every older session (the token's issue time must not be older)
  if (account.passwordChangedAt && payload.iat < Math.floor(account.passwordChangedAt.getTime() / 1000)) {
    throw new AppError('Your password was changed. Please log in again.', 401, { code: 'SESSION_EXPIRED' });
  }

  // logged in with a weak / example password: only these work until the password is changed
  if (account.mustChangePassword && !PASSWORD_CHANGE_ROUTES.some((r) => r.method === req.method && r.path.test(req.originalUrl.split('?')[0]))) {
    throw new AppError('Please choose a new, stronger password before you continue.', 403, { code: 'PASSWORD_CHANGE_REQUIRED' });
  }

  req.user = account;
  renewSession(req, res, payload); // activity keeps the login alive for another SESSION_TIMEOUT_MINUTES
  next();
});

/** Allows only the listed roles, e.g. requireRole('admin'). Use after protect. */
const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to do this.', 403, { code: 'FORBIDDEN' }));
    }
    return next();
  };

/** Blocks students who are not verified yet. Used on the listing, chat and rating routes. */
const requireVerified = (req, res, next) => {
  if (req.user.role === 'admin' || req.user.verificationStatus === 'verified') return next();
  return next(
    new AppError('Your student verification is not approved yet.', 403, { code: 'NOT_VERIFIED' })
  );
};

/**
 * Marketplace routes (listings, chat, orders, wallet, pickup spots): a student acts as themself; an
 * ADMIN acts through their linked marketplace account (see utils/staffAccount). Afterwards req.user is
 * always a User document; req.account is whoever actually logged in (for password checks).
 */
const asMarketplaceUser = asyncHandler(async (req, res, next) => {
  req.account = req.user;
  if (req.user.role === 'admin') {
    req.admin = req.user;
    req.user = await staffAccountFor(req.user);
  } else if (req.user.role !== 'student') {
    throw new AppError('You do not have permission to do this.', 403, { code: 'FORBIDDEN' });
  }
  next();
});

/** Read-only routes that admins also use for moderation: remembers the admin's marketplace id (if any), so
 *  "is this mine?" works, without swapping req.user. */
const withMarketplaceId = asyncHandler(async (req, res, next) => {
  if (req.user.role === 'admin') {
    const staff = await staffAccountFor(req.user, { create: false });
    req.marketplaceId = staff ? staff._id : null;
  } else {
    req.marketplaceId = req.user._id;
  }
  next();
});

module.exports = { protect, requireRole, requireVerified, asMarketplaceUser, withMarketplaceId };
