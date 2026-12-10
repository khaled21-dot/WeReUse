/**
 * Security checks: weak / example passwords, the forced password change, who may see sensitive data,
 * security headers, and the proxy setting that keeps rate limits from being bypassed.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_security_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'false';
process.env.WEAK_PASSWORD_CHECK = 'on'; // the other test files use example passwords on purpose
process.env.TRUST_PROXY = '2'; //          must be capped to 1 (see env.js)
process.env.MONGODB_URI = process.env.MONGODB_SECURITY_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_security_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-security-test-storage-${process.pid}`);

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const express = require('express');

const app = require('../src/app');
const env = require('../src/config/env');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const Admin = require('../src/models/Admin');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { isWeakPassword } = require('../src/utils/weakPasswords');
const { pageSecurityHeaders } = require('../src/utils/securityHeaders');
const sanitize = require('../src/middleware/sanitize');
const { loginAdmin } = require('./adminLogin');

const STRONG = 'Lantern-Orbit-58';
const jpg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(300, 7)]);

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), Admin.init()]);
  const file = await saveIdCard(createPlaceholderIdCard(), 'png');
  await Admin.create({
    name: 'Default Admin',
    email: 'admin@wereuse.com',
    phone: '01712345678',
    passwordHash: await Admin.hashPassword('Admin@12345'), // the example from .env.example
    universityRegNumber: 'ADMIN-0001',
    idCardImageUrl: file,
  });
  await User.create({ name: 'Verified Viewer', email: 'viewer@example.com', passwordHash: await User.hashPassword(STRONG), universityRegNumber: '241-35-001', verificationStatus: 'verified' });
  await User.create({ name: 'Pending Viewer', email: 'pending@example.com', passwordHash: await User.hashPassword(STRONG), universityRegNumber: '241-35-002', verificationStatus: 'pending' });
  await User.create({ name: 'Shown Student', email: 'shown@example.com', passwordHash: await User.hashPassword(STRONG), universityRegNumber: '241-35-003', verificationStatus: 'verified' });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('weak passwords', () => {
  it('knows the example and the most common passwords, in any spelling', () => {
    for (const p of ['Admin@12345', 'admin12345', 'Password1', 'P@ssw0rd', 'qwerty123', 'daffodil123']) assert.equal(isWeakPassword(p), true, p);
    assert.equal(isWeakPassword('rahim2024', { email: 'rahim@example.com' }), true); // the e-mail name + a number
    assert.equal(isWeakPassword(STRONG), false);
  });

  it('cannot be chosen when signing up', async () => {
    let req = request(app).post('/api/auth/register');
    const fields = { name: 'New Student', email: 'new@example.com', password: 'Password123', confirmPassword: 'Password123', universityRegNumber: '241-35-010', department: 'CSE' };
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    const res = await req.attach('idCard', jpg(), { filename: 'id.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 400);
    assert.match(res.body.errors.password, /too common/);
  });

  it('an account that logs in with one must change it first - nothing else works until then', async () => {
    const agent = request.agent(app);
    const login = await loginAdmin(agent, 'admin@wereuse.com', 'Admin@12345');
    assert.equal(login.status, 200);
    assert.equal(login.body.data.user.mustChangePassword, true);

    assert.equal((await agent.get('/api/auth/me')).status, 200);
    const blocked = await agent.get('/api/admin/stats');
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'PASSWORD_CHANGE_REQUIRED');
    assert.equal((await agent.get('/api/admin/verifications')).body.code, 'PASSWORD_CHANGE_REQUIRED');

    // the new one cannot be weak either
    const stillWeak = await agent.post('/api/profile/password').send({ currentPassword: 'Admin@12345', newPassword: 'Admin@54321', confirmPassword: 'Admin@54321' });
    assert.equal(stillWeak.status, 400);

    const changed = await agent.post('/api/profile/password').send({ currentPassword: 'Admin@12345', newPassword: STRONG, confirmPassword: STRONG });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal((await agent.get('/api/admin/stats')).status, 200);
    assert.equal((await agent.get('/api/auth/me')).body.data.user.mustChangePassword, false);
  });
});

describe('sensitive data', () => {
  it('students whose own ID is not checked yet see neither other students\' ID numbers nor the pickup map', async () => {
    const shown = await User.findOne({ email: 'shown@example.com' });
    const pending = request.agent(app);
    await pending.post('/api/auth/login').send({ email: 'pending@example.com', password: STRONG });
    const asPending = await pending.get(`/api/users/${shown.id}`);
    assert.equal(asPending.status, 200);
    assert.equal(asPending.body.data.profile.studentId, null);
    assert.equal(asPending.body.data.profile.email, undefined);
    assert.equal((await pending.get('/api/map/pickup-spots')).status, 403);

    const verified = request.agent(app);
    await verified.post('/api/auth/login').send({ email: 'viewer@example.com', password: STRONG });
    assert.equal((await verified.get(`/api/users/${shown.id}`)).body.data.profile.studentId, '241-35-003');
    assert.equal((await verified.get('/api/map/pickup-spots')).status, 200);
  });

  it('never returns password hashes, reset codes or ID card file names', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email: 'viewer@example.com', password: STRONG });
    const body = JSON.stringify(res.body);
    for (const secret of ['passwordHash', 'passwordReset', 'idCardImageUrl', 'regKey', 'emailChange']) assert.ok(!body.includes(secret), secret);
  });

  it('strips database operators and prototype keys from input', () => {
    const req = { body: { email: { $ne: null }, ['__proto__']: { admin: true }, nested: { constructor: { x: 1 }, 'a.b': 1, ok: 1 } }, query: {}, params: {} };
    sanitize(req, {}, () => {});
    assert.deepEqual(JSON.parse(JSON.stringify(req.body)), { email: {}, nested: { ok: 1 } });
    assert.equal({}.admin, undefined);
  });

  it('a wrong login never reveals whether the e-mail exists', async () => {
    const a = await request(app).post('/api/auth/login').send({ email: 'viewer@example.com', password: 'Nope-12345-x' });
    const b = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'Nope-12345-x' });
    assert.equal(a.status, b.status);
    assert.equal(a.body.message, b.body.message);
  });
});

describe('headers and proxies', () => {
  it('web pages get a strict Content-Security-Policy and cannot be framed', async () => {
    const mini = express();
    mini.use(pageSecurityHeaders);
    mini.get('/', (req, res) => res.send('ok'));
    const res = await request(mini).get('/');
    assert.match(res.headers['content-security-policy'], /script-src 'self'(;|$)/);
    assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(res.headers['x-frame-options'], 'DENY');
    assert.match(res.headers['strict-transport-security'], /max-age=31536000/);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  it('the API sends helmet headers and hides the framework', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  it('trusts at most one proxy, so a fake X-Forwarded-For cannot dodge rate limits', () => {
    assert.equal(env.TRUST_PROXY, 1);
    assert.equal(app.get('trust proxy'), 1);
  });
});
