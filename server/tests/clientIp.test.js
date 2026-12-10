/** The visitor IP used by the rate limits: only believed from the website (with the shared secret). */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';
process.env.PROXY_SHARED_SECRET = 'shared-proxy-secret-123';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { clientIp } = require('../src/utils/clientIp');
const { _test } = require('../src/middleware/rateLimiters');

const fakeReq = (headers, ip = '76.76.21.21') => ({ ip, get: (name) => headers[name.toLowerCase()] });

describe('visitor IP for rate limits', () => {
  it('uses the IP the website vouches for (right secret)', () => {
    const req = fakeReq({ 'x-wereuse-client-ip': '103.139.18.58', 'x-wereuse-proxy-key': 'shared-proxy-secret-123' });
    assert.equal(clientIp(req), '103.139.18.58');
  });

  it('ignores the header without the right secret (someone calling the server directly and faking it)', () => {
    assert.equal(clientIp(fakeReq({ 'x-wereuse-client-ip': '1.2.3.4' })), '76.76.21.21');
    assert.equal(clientIp(fakeReq({ 'x-wereuse-client-ip': '1.2.3.4', 'x-wereuse-proxy-key': 'guess' })), '76.76.21.21');
    assert.equal(clientIp(fakeReq({ 'x-wereuse-client-ip': '1.2.3.4', 'x-wereuse-proxy-key': '' })), '76.76.21.21');
  });

  it('ignores something that is not an IP address, even with the secret', () => {
    const req = fakeReq({ 'x-wereuse-client-ip': '1.2.3.4, 5.6.7.8', 'x-wereuse-proxy-key': 'shared-proxy-secret-123' });
    assert.equal(clientIp(req), '76.76.21.21');
  });

  it('counts an IPv6 address as its /64 block; IPv4 stays as it is', () => {
    assert.equal(_test.ipKey('2001:db8:abcd:12:1::5'), '2001:db8:abcd:12::/64');
    assert.equal(_test.ipKey('2001:0db8:abcd:0012:ffff:1:2:3'), '2001:db8:abcd:12::/64');
    assert.equal(_test.ipKey('::1'), '0:0:0:0::/64');
    assert.equal(_test.ipKey('103.139.18.58'), '103.139.18.58');
    assert.equal(_test.ipKey('::ffff:10.0.0.1'), '::ffff:10.0.0.1');
    const viaSite = fakeReq({ 'x-wereuse-client-ip': '2001:db8:abcd:12:aaaa::1', 'x-wereuse-proxy-key': 'shared-proxy-secret-123' });
    assert.equal(_test.byIp(viaSite), '2001:db8:abcd:12::/64');
  });
});
