/**
 * Login lock: 3 wrong passwords -> 30 minutes, 3 more -> 3 hours, 3 more -> 24 hours.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_loginlock_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'false';
process.env.MONGODB_URI = process.env.MONGODB_LOGINLOCK_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_loginlock_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-loginlock-test-storage-${process.pid}`);

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const LoginThrottle = require('../src/models/LoginThrottle');
const { lastCodeFor } = require('../src/utils/mailer');

const EMAIL = 'locked@example.com';
const login = (password, email = EMAIL) => request(app).post('/api/auth/login').send({ email, password });
const wrong = () => login('WrongPass9');
/** jump past the current lock (as if the time had passed) */
const expireLock = () => LoginThrottle.updateOne({ email: EMAIL }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
const minutesLeft = (res) => Math.round(res.body.details.retryAfterSeconds / 60);

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), LoginThrottle.init()]);
  await User.create({
    name: 'Locked Student',
    email: EMAIL,
    passwordHash: await User.hashPassword('Passw0rdOK'),
    universityRegNumber: '241-35-900',
    verificationStatus: 'verified',
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('login lock', () => {
  it('counts down, then pauses logins for 30 minutes after 3 wrong passwords - even the right password', async () => {
    let res = await wrong();
    assert.equal(res.status, 401);
    assert.equal(res.body.details.attemptsLeft, 2);
    assert.match(res.body.message, /2 attempts left before logging in is paused for 30 minutes/);
    res = await wrong();
    assert.match(res.body.message, /1 attempt left/);

    res = await wrong();
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 'LOGIN_LOCKED');
    assert.equal(minutesLeft(res), 30);
    assert.match(res.body.message, /paused for 30 minutes/);

    res = await login('Passw0rdOK'); // the right password does not help while locked
    assert.equal(res.status, 429);
    assert.match(res.body.message, /try again in (29|30) minutes/);
    assert.ok(Number(res.headers['retry-after']) > 1700);
  });

  it('the next 3 wrong passwords lock it for 3 hours, the 3 after that for 24 hours', async () => {
    await expireLock();
    await wrong();
    await wrong();
    let res = await wrong();
    assert.equal(res.status, 429);
    assert.equal(minutesLeft(res), 180);
    assert.match(res.body.message, /paused for 3 hours/);

    await expireLock();
    await wrong();
    res = await wrong();
    assert.match(res.body.message, /1 attempt left before logging in is paused for 24 hours/);
    res = await wrong();
    assert.equal(minutesLeft(res), 24 * 60);

    await expireLock(); // and it stays at 24 hours
    await wrong();
    await wrong();
    assert.equal(minutesLeft(await wrong()), 24 * 60);
  });

  it('a successful login after the lock starts the count again from the beginning', async () => {
    await expireLock();
    assert.equal((await login('Passw0rdOK')).status, 200);
    const res = await wrong();
    assert.match(res.body.message, /2 attempts left before logging in is paused for 30 minutes/);
    await login('Passw0rdOK');
  });

  it('a day without failed attempts also starts it again', async () => {
    await wrong();
    await wrong();
    await LoginThrottle.updateOne({ email: EMAIL }, { $set: { stage: 2, lastFailureAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } });
    const res = await wrong();
    assert.equal(res.status, 401);
    assert.match(res.body.message, /2 attempts left before logging in is paused for 30 minutes/);
    await login('Passw0rdOK');
  });

  it('resetting the password ends a lock', async () => {
    await wrong();
    await wrong();
    assert.equal((await wrong()).status, 429);
    await request(app).post('/api/auth/forgot-password').send({ email: EMAIL });
    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ email: EMAIL, code: lastCodeFor(EMAIL), newPassword: 'Brandnew123', confirmPassword: 'Brandnew123' });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal((await login('Brandnew123')).status, 200);
  });

  it('works the same for an address without an account, and is separate per address', async () => {
    const ghost = 'ghost@example.com';
    await login('x', ghost);
    await login('x', ghost);
    const res = await login('x', ghost);
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 'LOGIN_LOCKED');
    assert.equal((await login('Brandnew123')).status, 200); // another address is not affected
  });
});
