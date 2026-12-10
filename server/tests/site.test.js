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
const { DEFAULT_ABOUT, DEFAULT_VISION } = require('../src/controllers/siteController');
const { loginAdmin } = require('./adminLogin');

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
  assert.equal((await loginAdmin(admin, 'site-admin@example.com', 'Admin@12345')).status, 200);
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
    assert.equal(res.body.data.vision, DEFAULT_VISION);
    assert.deepEqual(res.body.data.contact, { email: '', phone: '', address: '', hours: '', note: '', facebook: '', twitter: '' });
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

  it('"Our vision": admins write it, leaving it out keeps it, and an empty vision hides the box', async () => {
    const about = 'WeReUse helps DIU students pass on what they no longer need.';
    const vision = 'Every useful thing on campus gets a second life.';
    let res = await admin.put('/api/admin/site').send({ about, vision, contact: CONTACT });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await request(app).get('/api/site')).body.data.vision, vision);

    res = await admin.put('/api/admin/site').send({ about, contact: CONTACT }); // an older client: no vision field
    assert.equal(res.body.data.vision, vision);

    res = await admin.put('/api/admin/site').send({ about, vision: '   ', contact: CONTACT });
    assert.equal(res.body.data.vision, '');
    assert.equal((await request(app).get('/api/site')).body.data.vision, '');

    res = await admin.put('/api/admin/site').send({ about, vision: 'x'.repeat(3001), contact: CONTACT });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.vision);
    assert.equal((await student.put('/api/admin/site').send({ about, vision: 'Mine now', contact: CONTACT })).status, 403);
  });

  it('Facebook and X (Twitter) links: tidied into full https links, and only those sites are accepted', async () => {
    const about = 'WeReUse helps DIU students pass on what they no longer need.';
    const put = (contact) => admin.put('/api/admin/site').send({ about, contact: { ...CONTACT, ...contact } });

    let res = await put({ facebook: 'facebook.com/wereuse', twitter: '@wereuse_bd' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.contact.facebook, 'https://facebook.com/wereuse');
    assert.equal(res.body.data.contact.twitter, 'https://x.com/wereuse_bd');
    res = await put({ facebook: 'http://www.facebook.com/groups/wereuse?ref=x', twitter: 'https://twitter.com/wereuse' });
    assert.equal(res.body.data.contact.facebook, 'https://www.facebook.com/groups/wereuse?ref=x');
    assert.equal(res.body.data.contact.twitter, 'https://twitter.com/wereuse');
    assert.equal((await request(app).get('/api/site')).body.data.contact.twitter, 'https://twitter.com/wereuse');

    for (const bad of [{ facebook: 'https://evil.example/facebook.com' }, { facebook: 'javascript:alert(1)' }, { twitter: 'https://x.com.evil.example/a' }, { facebook: 'https://facebook.com/' }, { twitter: 'https://user:pw@x.com/a' }]) {
      res = await put(bad);
      assert.equal(res.status, 400, JSON.stringify(bad));
      assert.ok(res.body.errors[`contact.${Object.keys(bad)[0]}`]);
    }
    res = await put({ facebook: '', twitter: '' });
    assert.equal(res.body.data.contact.facebook, '');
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
