/**
 * The visitor's IP address, for the per-IP rate limits.
 *
 * The website reaches this server through Vercel (client/vercel.json rewrites /api to Render), so req.ip
 * is one of Vercel's addresses, the same for many visitors. The website's middleware (client/middleware.js)
 * therefore adds two headers: the visitor's IP as Vercel saw it, and a shared secret. Only with the right
 * secret is that IP believed; anybody else (calling the server directly and faking the header) gets req.ip.
 */
const crypto = require('crypto');
const net = require('net');
const { PROXY_SHARED_SECRET } = require('../config/env');

const KEY_HEADER = 'x-wereuse-proxy-key';
const IP_HEADER = 'x-wereuse-client-ip';

function sameSecret(given) {
  if (!PROXY_SHARED_SECRET || typeof given !== 'string' || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(PROXY_SHARED_SECRET).digest();
  return crypto.timingSafeEqual(a, b);
}

/** The real visitor IP when the website vouches for it, otherwise req.ip. */
function clientIp(req) {
  const ip = String(req.get(IP_HEADER) || '').trim();
  if (ip && net.isIP(ip) && sameSecret(req.get(KEY_HEADER))) return ip;
  return req.ip;
}

module.exports = { clientIp, KEY_HEADER, IP_HEADER };
