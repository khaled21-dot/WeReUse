const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const { CLIENT_URLS, TRUST_PROXY, SERVE_CLIENT, isTest, isProd } = require('./config/env');
const { pageSecurityHeaders } = require('./utils/securityHeaders');
const sanitize = require('./middleware/sanitize');
const { apiLimiter } = require('./middleware/rateLimiters');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const routes = require('./routes');

const app = express();

app.disable('x-powered-by');
// On Render / behind Vercel's rewrite the visitor's IP is in X-Forwarded-For (rate limits need the real IP)
if (TRUST_PROXY) app.set('trust proxy', TRUST_PROXY);
// Optional: serve the built React app too (SERVE_CLIENT=true), so the whole site also works from this one
// address. Registered before helmet: its strict API headers (CSP) would block the app's photo previews.
const CLIENT_DIST = path.resolve(__dirname, '../../client/dist');
if (SERVE_CLIENT && fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
  const pages = express.Router();
  pages.use(pageSecurityHeaders); // CSP, no framing, HTTPS only ... (utils/securityHeaders.js)
  pages.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
  pages.get(/^\/(?!api(\/|$)|socket\.io)/, (req, res) => res.sendFile('index.html', { root: CLIENT_DIST, maxAge: 0 }));
  app.use(pages);
}

app.use(
  helmet({
    // The React app (another port) is allowed to load the authenticated ID card image.
    crossOriginResourcePolicy: { policy: 'same-site' },
    // HTTPS only (Render and Vercel always use HTTPS; locally it is plain http, so only in production)
    strictTransportSecurity: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
  })
);
app.use(
  cors({
    origin(origin, cb) {
      // allow tools without an Origin header (Postman, curl, same-origin requests)
      if (!origin || CLIENT_URLS.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true, // needed so the browser sends the httpOnly login cookie
  })
);
// request log
if (!isTest) app.use(morgan(':method :url :status :response-time ms - :res[content-length]'));

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());
app.use(sanitize);

app.use('/api', apiLimiter, routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
