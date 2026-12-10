/** The Gmail relay sender (server/gmail-relay): what it sends, and that failures are noticed. No network. */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';
process.env.GMAIL_SCRIPT_URL = 'https://script.google.com/macros/s/TEST/exec';
process.env.GMAIL_SCRIPT_SECRET = 'relay-secret';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { _test } = require('../src/utils/mailer');

const message = { to: 'student@example.com', subject: 'Your WeReUse verification code', text: 'Hi, 123456', html: '<p>123456</p>' };
const fakeFetch = (status, body, seen) => async (url, opts) => {
  if (seen) Object.assign(seen, { url, opts, body: JSON.parse(opts.body) });
  return { ok: status >= 200 && status < 300, status, text: async () => body };
};

describe('Gmail relay', () => {
  it('posts the message and the secret to the script, following its redirect', async () => {
    const seen = {};
    await _test.sendWithGmailScript(message, fakeFetch(200, '{"ok":true}', seen));
    assert.equal(seen.url, 'https://script.google.com/macros/s/TEST/exec');
    assert.equal(seen.opts.method, 'POST');
    assert.equal(seen.opts.redirect, 'follow');
    assert.equal(seen.body.secret, 'relay-secret');
    assert.equal(seen.body.to, 'student@example.com');
    assert.equal(seen.body.subject, message.subject);
    assert.equal(seen.body.html, message.html);
    assert.ok(seen.body.name);
  });

  it('treats a refusal, an error page or an HTTP error as a failure (so another way is tried)', async () => {
    await assert.rejects(_test.sendWithGmailScript(message, fakeFetch(200, '{"ok":false,"error":"forbidden"}')), /forbidden/);
    await assert.rejects(_test.sendWithGmailScript(message, fakeFetch(200, '<html>Sign in</html>')), /did not send/);
    await assert.rejects(_test.sendWithGmailScript(message, fakeFetch(500, '{"ok":true}')), /500/);
  });
});
