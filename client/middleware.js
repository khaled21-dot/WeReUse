/**
 * Vercel Routing Middleware (runs at Vercel's edge, before the /api rewrite to the server on Render).
 *
 * The server's per-IP rate limits would otherwise see Vercel's address for every visitor. This adds the
 * visitor's real IP (as Vercel saw it - Vercel sets x-real-ip itself, so visitors cannot fake it here)
 * plus a shared secret, which the server checks before believing the IP (server/src/utils/clientIp.js).
 *
 * Needs PROXY_SHARED_SECRET in the Vercel project's environment variables - the same value as on Render.
 * Without it, requests simply pass through unchanged.
 */
export const config = { matcher: '/api/:path*' };

/** Let the request continue, with these request headers (Vercel's middleware protocol, as @vercel/functions' next()). */
function continueWith(requestHeaders) {
  const headers = new Headers();
  headers.set('x-middleware-next', '1');
  if (requestHeaders) {
    const keys = [];
    for (const [key, value] of requestHeaders) {
      headers.set(`x-middleware-request-${key}`, value);
      keys.push(key);
    }
    headers.set('x-middleware-override-headers', keys.join(','));
  }
  return new Response(null, { headers });
}

export default function middleware(request) {
  try {
    const secret = (typeof process !== 'undefined' && process.env && process.env.PROXY_SHARED_SECRET) || '';
    const ip = request.headers.get('x-real-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    if (!secret || !ip) return continueWith(null);

    const headers = new Headers(request.headers);
    headers.set('x-wereuse-client-ip', ip); //   always overwritten here, so a visitor's own value never gets through
    headers.set('x-wereuse-proxy-key', secret);
    return continueWith(headers);
  } catch {
    return continueWith(null); // never break the API because of this
  }
}
