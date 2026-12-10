/**
 * Admin login with an e-mailed code, and the 30-minute session timeout.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_session_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_SESSION_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_session_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const path = require('path');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-session-test-storage-${process.pid}`);

const fs = require('fs');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const Admin = require('../src/models/Admin');
const User = require('../src/models/User');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { lastCodeFor, outbox } = require('../src/utils/mailer');
const { JWT_SECRET, COOKIE_NAME, SESSION_TIMEOUT_MINUTES } = require('../src/config/env');
const { clearFailures } = require('../src/utils/loginLock');

const ADMIN_EMAIL = 'code-admin@example.com';
let adminId;
let studentId;

const cookieOf = (res) => {
  const c = (res.headers['set-cookie'] || []).find((x) => x.startsWith(`${COOKIE_NAME}=`));
  return c ? c.split(';')[0].split('=')[1] : null;
};
const step1 = () => request(app).post('/api/auth/login').send({ email: ADMIN_EMAIL, password: 'Admin@12345' });
const wrongCodeFor = (code) => (code === '000000' ? '111111' : '000000');
/** A login token that was issued `minutesAgo` minutes ago (as if it had been sitting in the browser). */
const oldToken = (id, type, minutesAgo, lifeMinutes = SESSION_TIMEOUT_MINUTES) => {
  const iat = Math.floor(Date.now() / 1000) - minutesAgo * 60;
  return jwt.sign({ id: String(id), type, iat, exp: iat + lifeMinutes * 60 }, JWT_SECRET, { algorithm: 'HS256' });
};

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([Admin.init(), User.init()]);
  const file = await saveIdCard(createPlaceholderIdCard(), 'png');
  const a = await Admin.create({ name: 'Code Admin', email: ADMIN_EMAIL, phone: '01712345678', passwordHash: await Admin.hashPassword('Admin@12345'), universityRegNumber: 'ADMIN-0201', idCardImageUrl: file });
  adminId = String(a._id);
  const s = await User.create({ name: 'Plain Student', email: 'plain@example.com', passwordHash: await Admin.hashPassword('Passw0rdOK'), universityRegNumber: '241-35-321', department: 'CSE', batch: '42', idCardImageUrl: file, verificationStatus: 'verified' });
  studentId = String(s._id);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('Admin login needs a code from the admin’s e-mail', () => {
  it('the right password alone does not log an admin in: a code is e-mailed instead', async () => {
    const before = outbox.length;
    const res = await step1();
    assert.equal(res.status, 200);
    assert.equal(res.body.data.codeRequired, true);
    assert.ok(res.body.data.ticket);
    assert.equal(cookieOf(res), null, 'no login cookie yet');
    assert.equal(outbox.length, before + 1);
    assert.equal(outbox.at(-1).to, ADMIN_EMAIL);
    assert.match(outbox.at(-1).subject, /admin login code/i);
    // the ticket is not a login: it cannot be used as a Bearer token
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.ticket}`)).status, 401);
    // nothing about the code is in the account JSON
    assert.equal(JSON.stringify((await Admin.findById(adminId)).toJSON()).includes('loginCode'), false);
  });

  it('the right code logs the admin in (once)', async () => {
    const first = await step1();
    const code = lastCodeFor(ADMIN_EMAIL);
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login/verify-code').send({ ticket: first.body.data.ticket, code });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.role, 'admin');
    assert.equal(res.body.data.sessionTimeoutMinutes, SESSION_TIMEOUT_MINUTES);
    assert.equal(jwt.decode(cookieOf(res)).type, 'admin');
    assert.equal((await agent.get('/api/auth/me')).status, 200);
    // the same code cannot be used again
    const again = await request(app).post('/api/auth/login/verify-code').send({ ticket: first.body.data.ticket, code });
    assert.equal(again.status, 401);
    assert.equal(again.body.code, 'LOGIN_CODE_EXPIRED');
  });

  it('wrong codes are counted; after 5 the admin must start again', async () => {
    const first = await step1();
    const { ticket } = first.body.data;
    const wrong = wrongCodeFor(lastCodeFor(ADMIN_EMAIL));
    const r1 = await request(app).post('/api/auth/login/verify-code').send({ ticket, code: wrong });
    assert.equal(r1.status, 400);
    assert.match(r1.body.message, /4 attempts left/);
    for (let i = 0; i < 4; i += 1) await request(app).post('/api/auth/login/verify-code').send({ ticket, code: wrong });
    const blocked = await request(app).post('/api/auth/login/verify-code').send({ ticket, code: lastCodeFor(ADMIN_EMAIL) });
    assert.equal(blocked.status, 429);
    assert.equal(cookieOf(blocked), null);
  });

  it('a newer login makes the older ticket useless; forged tickets are refused', async () => {
    const older = await step1();
    const olderCode = lastCodeFor(ADMIN_EMAIL);
    await step1();
    const res = await request(app).post('/api/auth/login/verify-code').send({ ticket: older.body.data.ticket, code: olderCode });
    assert.equal(res.status, 401);
    const forged = jwt.sign({ id: adminId, nonce: 'x', purpose: 'admin-login' }, JWT_SECRET);
    assert.equal((await request(app).post('/api/auth/login/verify-code').send({ ticket: forged, code: '123456' })).status, 401);
    assert.equal((await request(app).post('/api/auth/login/verify-code').send({ ticket: { $ne: null }, code: '123456' })).status, 400);
  });

  it('an expired code is refused', async () => {
    const first = await step1();
    await Admin.updateOne({ _id: adminId }, { $set: { 'loginCode.expiresAt': new Date(Date.now() - 1000) } });
    const res = await request(app).post('/api/auth/login/verify-code').send({ ticket: first.body.data.ticket, code: lastCodeFor(ADMIN_EMAIL) });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'CODE_EXPIRED');
  });

  it('a new code can be asked for after a minute; the old code then stops working', async () => {
    const first = await step1();
    const { ticket } = first.body.data;
    const oldCode = lastCodeFor(ADMIN_EMAIL);
    const tooSoon = await request(app).post('/api/auth/login/resend-code').send({ ticket });
    assert.equal(tooSoon.status, 429);
    await Admin.updateOne({ _id: adminId }, { $set: { 'loginCode.sentAt': new Date(Date.now() - 61 * 1000) } });
    const resent = await request(app).post('/api/auth/login/resend-code').send({ ticket });
    assert.equal(resent.status, 200);
    const newCode = lastCodeFor(ADMIN_EMAIL);
    if (newCode !== oldCode) {
      assert.equal((await request(app).post('/api/auth/login/verify-code').send({ ticket, code: oldCode })).status, 400);
    }
    assert.equal((await request(app).post('/api/auth/login/verify-code').send({ ticket, code: newCode })).status, 200);
  });

  it('a wrong password still sends no code', async () => {
    const before = outbox.length;
    const res = await request(app).post('/api/auth/login').send({ email: ADMIN_EMAIL, password: 'WrongPass1' });
    assert.equal(res.status, 401);
    assert.equal(outbox.length, before);
    await clearFailures(ADMIN_EMAIL);
  });

  it('students still log in with their password only', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'plain@example.com', password: 'Passw0rdOK' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.role, 'student');
    assert.ok(cookieOf(res));
  });
});

describe('Session timeout (30 minutes without activity)', () => {
  it('the login lasts 30 minutes', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'plain@example.com', password: 'Passw0rdOK' });
    const p = jwt.decode(cookieOf(res));
    assert.equal(SESSION_TIMEOUT_MINUTES, 30);
    assert.equal(p.exp - p.iat, 30 * 60);
    assert.match(res.headers['set-cookie'][0], /Max-Age=1800/);
  });

  it('after 30 minutes without activity the login has ended', async () => {
    const token = oldToken(studentId, 'student', 31);
    const res = await request(app).get('/api/auth/me').set('Cookie', `${COOKIE_NAME}=${token}`);
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'SESSION_EXPIRED');
    assert.match(res.body.message, /30 minutes without activity/);
  });

  it('activity renews the session, so it counts from the last activity', async () => {
    const token = oldToken(studentId, 'student', 20); // 10 minutes left
    const res = await request(app).get('/api/auth/me').set('Cookie', `${COOKIE_NAME}=${token}`).set('X-User-Active', '1');
    assert.equal(res.status, 200);
    const renewed = cookieOf(res);
    assert.ok(renewed, 'a fresh cookie');
    const p = jwt.decode(renewed);
    assert.ok(p.exp - Math.floor(Date.now() / 1000) > 29 * 60);
  });

  it('background refreshes (no activity) do not keep the session alive', async () => {
    const token = oldToken(studentId, 'student', 20);
    const res = await request(app).get('/api/auth/me').set('Cookie', `${COOKIE_NAME}=${token}`);
    assert.equal(res.status, 200);
    assert.equal(cookieOf(res), null);
  });

  it('changes (POST, PATCH...) always count as activity', async () => {
    const token = oldToken(studentId, 'student', 20);
    const res = await request(app).post('/api/notifications/read-all').set('Cookie', `${COOKIE_NAME}=${token}`);
    assert.ok(res.status < 500);
    if (res.status === 200) assert.ok(cookieOf(res));
  });

  it('a token from before this change (7 days long) also ends after 30 minutes', async () => {
    const token = oldToken(studentId, 'student', 40, 7 * 24 * 60);
    const res = await request(app).get('/api/auth/me').set('Cookie', `${COOKIE_NAME}=${token}`).set('X-User-Active', '1');
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'SESSION_EXPIRED');
  });
});
