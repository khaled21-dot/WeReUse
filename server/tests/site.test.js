/**
 * The public About and Contact pages, edited by the admins.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_site_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_SITE_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_site_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const path = require('path');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-site-test-storage-${process.pid}`);

const fs = require('fs');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const Admin = require('../src/models/Admin');
const User = require('../src/models/User');
const SiteInfo = require('../src/models/SiteInfo');
const AdminActionLog = require('../src/models/AdminActionLog');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { DEFAULT_ABOUT } = require('../src/controllers/siteController');

let admin;
let student;
const CONTACT = { email: 'Help@WeReUse.example', phone: '+880 1712-345678', address: 'DIU Smart City, Ashulia', hours: 'Sun-Thu, 9am-5pm', note: 'We usually reply within a day.' };

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([Admin.init(), User.init(), SiteInfo.init(), AdminActionLog.init()]);
  const file = await saveIdCard(createPlaceholderIdCard(), 'png');
  await Admin.create({ name: 'Site Admin', email: 'site-admin@example.com', phone: '01712345678', passwordHash: await Admin.hashPassword('Admin@12345'), universityRegNumber: 'ADMIN-0101', idCardImageUrl: file });
  admin = request.agent(app);
  assert.equal((await admin.post('/api/auth/login').send({ email: 'site-admin@example.com', password: 'Admin@12345' })).status, 200);
  await User.create({ name: 'Plain Student', email: 'plain@example.com', passwordHash: await Admin.hashPassword('Passw0rdOK'), universityRegNumber: '241-35-321', department: 'CSE', batch: '42', idCardImageUrl: file, verificationStatus: 'verified' });
  student = request.agent(app);
  assert.equal((await student.post('/api/auth/login').send({ email: 'plain@example.com', password: 'Passw0rdOK' })).status, 200);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('About and Contact pages', () => {
  it('anyone can read them without logging in; a default About text is shown until an admin writes one', async () => {
    const res = await request(app).get('/api/site');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.about, DEFAULT_ABOUT);
    assert.deepEqual(res.body.data.contact, { email: '', phone: '', address: '', hours: '', note: '' });
  });

  it('an admin edits both; the change is public straight away and is logged', async () => {
    const about = 'WeReUse helps DIU students pass on what they no longer need.\n\nRun by the student council.';
    const res = await admin.put('/api/admin/site').send({ about, contact: CONTACT });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const pub = await request(app).get('/api/site');
    assert.equal(pub.body.data.about, about);
    assert.equal(pub.body.data.contact.email, 'help@wereuse.example');
    assert.equal(pub.body.data.contact.phone, CONTACT.phone);
    assert.equal(pub.body.data.contact.hours, CONTACT.hours);
    assert.ok(await AdminActionLog.exists({ actionType: 'update_site_info' }));

    // empty contact fields are allowed (they are simply not shown)
    const cleared = await admin.put('/api/admin/site').send({ about, contact: { ...CONTACT, phone: '', note: '' } });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.data.contact.phone, '');
    assert.equal(await SiteInfo.countDocuments(), 1, 'always one document');
  });

  it('only admins can edit, and the fields are checked', async () => {
    assert.equal((await request(app).put('/api/admin/site').send({ about: 'x'.repeat(30), contact: {} })).status, 401);
    assert.equal((await student.put('/api/admin/site').send({ about: 'x'.repeat(30), contact: {} })).status, 403);

    let res = await admin.put('/api/admin/site').send({ about: 'short', contact: {} });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.about);
    res = await admin.put('/api/admin/site').send({ about: 'A long enough description of WeReUse.', contact: { email: 'not-an-email', phone: 'call me' } });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors['contact.email']);
    assert.ok(res.body.errors['contact.phone']);
    res = await admin.put('/api/admin/site').send({ about: 'A long enough description of WeReUse.', contact: { email: { $ne: null } } });
    assert.equal(res.status, 400);
  });
});
