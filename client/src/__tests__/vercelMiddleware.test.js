import { afterEach, describe, expect, it } from 'vitest';
import middleware, { config } from '../../middleware.js';

const req = (headers) => new Request('https://wereuse-deploy.vercel.app/api/auth/login', { headers });
const passed = (res) => {
  const keys = (res.headers.get('x-middleware-override-headers') || '').split(',').filter(Boolean);
  return Object.fromEntries(keys.map((k) => [k, res.headers.get(`x-middleware-request-${k}`)]));
};

afterEach(() => {
  delete process.env.PROXY_SHARED_SECRET;
});

describe('Vercel middleware (visitor IP for the server)', () => {
  it('only runs for the API', () => {
    expect(config.matcher).toBe('/api/:path*');
  });

  it('adds the visitor IP that Vercel saw and the shared secret, and keeps every other header', () => {
    process.env.PROXY_SHARED_SECRET = 's3cret';
    const res = middleware(req({ 'x-real-ip': '103.139.18.58', cookie: 'wereuse_token=abc', 'x-wereuse-client-ip': '6.6.6.6' }));
    expect(res.headers.get('x-middleware-next')).toBe('1');
    const h = passed(res);
    expect(h['x-wereuse-client-ip']).toBe('103.139.18.58'); // the visitor's own fake value is replaced
    expect(h['x-wereuse-proxy-key']).toBe('s3cret');
    expect(h.cookie).toBe('wereuse_token=abc'); // the login cookie still reaches the server
  });

  it('passes requests through untouched when no secret is set', () => {
    const res = middleware(req({ 'x-real-ip': '103.139.18.58' }));
    expect(res.headers.get('x-middleware-next')).toBe('1');
    expect(res.headers.get('x-middleware-override-headers')).toBeNull();
  });
});
