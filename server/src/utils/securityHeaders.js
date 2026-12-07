/**
 * Security headers for the web pages (the React app). The same values are in client/vercel.json for the
 * copy that Vercel serves - keep the two in step.
 *
 *  Content-Security-Policy: the browser only runs this site's own scripts (no inline or injected scripts, no
 *    eval), images only from here, blob:/data: (photo previews, QR code) and OpenStreetMap tiles; the page can
 *    not be put inside another site's frame (clickjacking).
 *  Strict-Transport-Security: always HTTPS. Permissions-Policy: location for map sharing only; no camera, microphone etc.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // React style attributes and the map library's positioning
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const HEADERS = {
  'Content-Security-Policy': CSP,
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Express middleware for the web pages */
function pageSecurityHeaders(req, res, next) {
  res.set(HEADERS);
  next();
}

module.exports = { pageSecurityHeaders, HEADERS, CSP };
