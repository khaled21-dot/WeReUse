const rateLimit = require('express-rate-limit');
const { isTest } = require('../config/env');

const net = require('net');
const { clientIp } = require('../utils/clientIp');

/** The rate-limit key for a visitor: their IP (an IPv6 address counts as its /64 block, which one person
 *  usually controls whole, so switching addresses inside it does not reset the limit). */
function ipKey(ip) {
  if (net.isIPv6(ip) && !ip.startsWith('::ffff:')) {
    const full = ip.includes('::')
      ? (() => {
          const [head, tail] = ip.split('::');
          const h = head ? head.split(':') : [];
          const t = tail ? tail.split(':') : [];
          return [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
        })()
      : ip.split(':');
    return `${full.slice(0, 4).map((p) => p.toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`;
  }
  return ip;
}
const byIp = (req) => ipKey(clientIp(req));

const make = (windowMs, limit, message, extra = {}) =>
  rateLimit({
    windowMs,
    limit,
    keyGenerator: byIp, // the visitor's real IP, also through the website (see utils/clientIp.js)
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => isTest,
    message: { success: false, code: 'RATE_LIMITED', message },
    ...extra,
  });

// General protection for the whole API
exports.apiLimiter = make(
  15 * 60 * 1000,
  1000,
  'Too many requests. Please slow down and try again in a few minutes.'
);

// Only FAILED logins count, so normal users are never locked out (brute-force protection)
exports.loginLimiter = make(
  15 * 60 * 1000,
  30,
  'Too many failed login attempts. Please wait 15 minutes and try again.',
  { skipSuccessfulRequests: true }
);

// Slows down mass fake-account creation
exports.registerLimiter = make(
  60 * 60 * 1000,
  30,
  'Too many sign-ups from this network. Please try again in an hour.'
);

// Sending e-mails: stops people using us to flood somebody's inbox with codes
exports.codeRequestLimiter = make(
  60 * 60 * 1000,
  20,
  'Too many verification e-mails were requested from this network. Please try again in an hour.'
);

// Guessing codes (each code also locks itself after 5 wrong attempts)
exports.codeVerifyLimiter = make(
  15 * 60 * 1000,
  40,
  'Too many code attempts. Please wait a few minutes and try again.'
);

// Only FAILED password changes count (someone trying passwords on a logged-in session)
exports.passwordChangeLimiter = make(
  15 * 60 * 1000,
  10,
  'Too many failed attempts. Please wait 15 minutes and try again.',
  { skipSuccessfulRequests: true }
);

// Posting products: stops one account flooding the marketplace with listings and uploads
exports.listingCreateLimiter = make(
  60 * 60 * 1000,
  30,
  'You are posting too quickly. Please try again in a little while.'
);

// Chat. Limited per logged-in student (not per network address), so a whole campus on one Wi-Fi is not affected.
const perStudent = (req) => (req.user ? String(req.user._id) : byIp(req));

// Sending messages and offers
exports.messageLimiter = make(60 * 1000, 40, 'You are sending messages too quickly. Please wait a moment.', { keyGenerator: perStudent });

// Opening chats with many different sellers (stops mass-messaging)
exports.startChatLimiter = make(60 * 60 * 1000, 40, 'You have opened many chats recently. Please try again in a little while.', { keyGenerator: perStudent });

// Paying for items (demo wallet)
exports.orderLimiter = make(60 * 60 * 1000, 60, 'You are making purchases too quickly. Please try again in a little while.', { keyGenerator: perStudent });

// The complaint box: enough for real problems, not for flooding the admins
exports.complaintLimiter = make(24 * 60 * 60 * 1000, 10, 'You have sent many complaints today. Please wait for the admins to respond.', { keyGenerator: perStudent });

// Reporting other students, and rating from profiles
exports.reportLimiter = make(24 * 60 * 60 * 1000, 20, 'You have sent many reports today. Please wait for the admins to review them.', { keyGenerator: perStudent });
exports.ratingLimiter = make(60 * 60 * 1000, 60, 'You are rating too quickly. Please try again in a little while.', { keyGenerator: perStudent });

// WeReUse AI Assistant price checks (cheap, but no need for thousands a minute)
exports.aiLimiter = make(60 * 1000, 60, 'WeReUse AI Assistant needs a short break. Please try again in a minute.', { keyGenerator: perStudent });

// Map place search: it uses a shared free service (OpenStreetMap Nominatim), so keep it modest
exports.geocodeLimiter = make(60 * 1000, 30, 'Too many map searches. Please wait a minute and try again.');

// Support chat: plenty for a real conversation, not enough to flood the admin team
exports.supportLimiter = make(10 * 60 * 1000, 30, 'You are sending messages to support very quickly. Please wait a few minutes.');

exports._test = { ipKey, byIp };
