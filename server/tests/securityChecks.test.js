/**
 * Attack-style security checks: changing ids in URLs (IDOR), database (NoSQL) injection, scripts in sign-up
 * fields, and non-photo uploads. Every IDOR case also checks that NOTHING changed in the database.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_security_checks_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'false';
process.env.MONGODB_URI = process.env.MONGODB_SECURITY_CHECKS_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_security_checks_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-security-checks-test-storage-${process.pid}`);

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const Admin = require('../src/models/Admin');
const Listing = require('../src/models/Listing');
const Order = require('../src/models/Order');
const Conversation = require('../src/models/Conversation');
const Notification = require('../src/models/Notification');
const SupportThread = require('../src/models/SupportThread');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { lastCodeFor } = require('../src/utils/mailer');
const { loginAdmin } = require('./adminLogin');
const { jpg } = require('./images'); // small REAL photos: uploads are decoded and re-saved

const REFUSED = [401, 403, 404];
const refused = (res, what) => assert.ok(REFUSED.includes(res.status), `${what}: expected 401/403/404, got ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);

let admin;
let adminId;
let category;
let seller;
let buyer;
let outsider;
let listingId;
let conversationId;
let orderId;
let notificationId;
let spotId;

async function makeStudent(key, n) {
  const agent = request.agent(app);
  const email = `${key}@example.com`;
  let form = agent.post('/api/auth/register');
  const fields = { name: `Student ${key}`, email, password: 'Passw0rdOK', confirmPassword: 'Passw0rdOK', universityRegNumber: `241-35-${String(n).padStart(3, '0')}`, department: 'CSE', batch: '42' };
  for (const [k, v] of Object.entries(fields)) form = form.field(k, v);
  assert.equal((await form.attach('idCard', jpg(), { filename: 'id.jpg', contentType: 'image/jpeg' })).status, 202);
  const res = await agent.post('/api/auth/verify-email').send({ email, code: lastCodeFor(email) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.data.user.id;
  assert.equal((await admin.patch(`/api/admin/verifications/${id}/approve`)).status, 200);
  return { agent, id };
}

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User, Admin, Listing, Order, Conversation, Notification, SupportThread].map((m) => m.init()));

  const file = await saveIdCard(createPlaceholderIdCard(), 'png');
  adminId = String((await Admin.create({ name: 'Test Admin', email: 'admin@example.com', phone: '01712345678', passwordHash: await Admin.hashPassword('Admin@12345'), universityRegNumber: 'ADMIN-0001', idCardImageUrl: file }))._id);
  admin = request.agent(app);
  assert.equal((await loginAdmin(admin, 'admin@example.com', 'Admin@12345')).status, 200);
  category = (await admin.post('/api/admin/categories').send({ name: 'Books', isActive: true })).body.data.category.id;

  seller = await makeStudent('seller', 1);
  buyer = await makeStudent('buyer', 2);
  outsider = await makeStudent('outsider', 3);

  let form = seller.agent.post('/api/listings');
  for (const [k, v] of Object.entries({ title: 'Calculus textbook', description: 'Thomas Calculus, 14th edition, clean.', category, listingType: 'sell', price: '450', condition: 'new' })) form = form.field(k, v);
  const posted = await form.attach('images', jpg(), { filename: 'p.jpg', contentType: 'image/jpeg' });
  assert.equal(posted.status, 201, JSON.stringify(posted.body));
  listingId = posted.body.data.listing.id;

  const chat = await buyer.agent.post('/api/conversations').send({ listingId });
  assert.ok([200, 201].includes(chat.status), JSON.stringify(chat.body));
  conversationId = chat.body.data.conversation.id;

  orderId = String((await Order.create({ listing: listingId, buyer: buyer.id, seller: seller.id, amount: 450, source: 'direct', pickupLocation: { label: 'Library' } }))._id);
  notificationId = String((await Notification.create({ userId: seller.id, type: 'support', message: 'Private note for the seller' }))._id);
  await User.updateOne({ _id: seller.id }, { $push: { pickupLocations: { label: 'Library gate' } } });
  spotId = String((await User.findById(seller.id).lean()).pickupLocations[0]._id);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe("changing ids in the URL never reaches another student's data", () => {
  it("someone else's item cannot be edited, closed or deleted", async () => {
    refused(await outsider.agent.patch(`/api/listings/${listingId}`).field('title', 'Hacked title'), 'edit item');
    refused(await outsider.agent.patch(`/api/listings/${listingId}/status`).send({ status: 'closed' }), 'close item');
    refused(await outsider.agent.delete(`/api/listings/${listingId}`), 'delete item');
    const item = await Listing.findById(listingId).lean();
    assert.equal(item.title, 'Calculus textbook');
    assert.equal(item.status, 'available');
  });

  it("someone else's chat cannot be read, written to or marked read", async () => {
    refused(await outsider.agent.get(`/api/conversations/${conversationId}`), 'open chat');
    refused(await outsider.agent.get(`/api/conversations/${conversationId}/messages`), 'read messages');
    const send = await outsider.agent.post(`/api/conversations/${conversationId}/messages`).send({ kind: 'text', encrypted: { iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'AAAA' } });
    assert.ok([400, ...REFUSED].includes(send.status), `send: ${send.status}`);
    refused(await outsider.agent.post(`/api/conversations/${conversationId}/read`), 'mark chat read');
    const listed = await outsider.agent.get('/api/conversations');
    assert.ok(!JSON.stringify(listed.body).includes(conversationId), 'the chat must not appear in the outsider\'s inbox');
    const Message = require('../src/models/Message');
    assert.equal(await Message.countDocuments({ conversation: conversationId, sender: outsider.id }), 0);
  });

  it("someone else's order cannot be rated, and their notification cannot be marked read", async () => {
    refused(await outsider.agent.post(`/api/orders/${orderId}/rating`).send({ stars: 1, comment: 'bad' }), 'rate order');
    const Rating = require('../src/models/Rating');
    assert.equal(await Rating.countDocuments({ buyer: outsider.id }), 0);

    await outsider.agent.patch(`/api/notifications/${notificationId}/read`);
    assert.equal((await Notification.findById(notificationId).lean()).isRead, false);
    const mine = await outsider.agent.get('/api/notifications');
    assert.ok(!JSON.stringify(mine.body).includes('Private note for the seller'));
  });

  it("someone else's pickup spot cannot be deleted; orders and wallets only show your own", async () => {
    await outsider.agent.delete(`/api/profile/pickup-locations/${spotId}`);
    assert.equal((await User.findById(seller.id).lean()).pickupLocations.length, 1);

    for (const role of ['buying', 'selling']) {
      const res = await outsider.agent.get(`/api/orders?role=${role}`);
      assert.ok(!JSON.stringify(res.body).includes(orderId), `orders (${role}) must not include another student's order`);
    }
    const wallet = await outsider.agent.get(`/api/wallet?userId=${seller.id}`);
    assert.ok(!JSON.stringify(wallet.body).includes(seller.id), 'the wallet ignores a userId in the URL');
  });

  it("another student's or an admin's ID card photo cannot be opened", async () => {
    refused(await outsider.agent.get(`/api/verification/id-card/${seller.id}`), 'student ID card');
    refused(await outsider.agent.get(`/api/admin/id-card/${adminId}`), 'admin ID card');
    assert.equal((await seller.agent.get(`/api/verification/id-card/${seller.id}`)).status, 200); // the owner can
  });

  it('every admin address refuses students, whatever id is in it', async () => {
    const id = seller.id;
    const attempts = [
      ['get', '/api/admin/stats'],
      ['get', '/api/admin/verifications'],
      ['patch', `/api/admin/verifications/${id}/approve`],
      ['post', `/api/admin/students/${id}/promote`],
      ['get', '/api/admin/admins'],
      ['delete', `/api/admin/admins/${adminId}`],
      ['get', `/api/admin/wallets/${id}/transactions`],
      ['post', `/api/admin/wallets/${id}/adjust`],
      ['post', `/api/admin/users/${id}/moderate`],
      ['delete', `/api/admin/users/${id}`],
      ['get', '/api/admin/support'],
      ['get', `/api/admin/team-chats/${adminId}`],
      ['put', '/api/admin/site'],
      ['post', '/api/ai/model/retrain'],
    ];
    for (const [method, url] of attempts) {
      assert.equal((await outsider.agent[method](url).send({ amount: 999, type: 'credit', action: 'ban' })).status, 403, `${method.toUpperCase()} ${url} (student)`);
      assert.equal((await request(app)[method](url)).status, 401, `${method.toUpperCase()} ${url} (logged out)`);
    }
    assert.equal((await User.findById(id).lean()).status, 'active');
    assert.ok(await Admin.exists({ _id: adminId }));
  });
});

describe('database (NoSQL) injection', () => {
  it('login refuses query operators instead of text, and never logs anyone in', async () => {
    const attempts = [
      { email: { $ne: null }, password: { $ne: null } },
      { email: 'seller@example.com', password: { $gt: '' } },
      { email: { $regex: '.*' }, password: 'x' },
      { email: "seller@example.com' || '1'=='1", password: "' || '1'=='1" },
      { email: 'seller@example.com', password: ['Passw0rdOK'] },
    ];
    for (const body of attempts) {
      const res = await request(app).post('/api/auth/login').send(body);
      assert.ok([400, 401].includes(res.status), `${JSON.stringify(body)} -> ${res.status}`);
      assert.equal(res.headers['set-cookie'], undefined, 'no login cookie');
    }
  });

  it('search and filters treat input as plain text: no operators, no regex tricks, no slow regex', async () => {
    const all = await buyer.agent.get('/api/listings');
    assert.equal(all.status, 200);
    assert.ok(all.body.data.listings.length >= 1);

    // ".*" would match everything as a regex; as plain text it matches nothing
    const star = await buyer.agent.get('/api/listings').query({ search: '.*' });
    assert.equal(star.status, 200);
    assert.equal(star.body.data.listings.length, 0);

    // operator objects in the query string (?search[$ne]=x, ?category[$ne]=...) are stripped or refused
    for (const qs of ['search[$ne]=x', 'search[$regex]=.*', 'category[$ne]=000000000000000000000000', 'seller[$ne]=x&status[$ne]=available', 'minPrice[$gt]=0']) {
      const res = await buyer.agent.get(`/api/listings?${qs}`);
      assert.ok([200, 400].includes(res.status), `${qs} -> ${res.status}`);
      if (res.status === 200) assert.ok(res.body.data.listings.every((l) => l.status === 'available'), qs);
    }

    // a catastrophic-backtracking pattern is escaped, so it answers quickly
    const t = Date.now();
    const slow = await buyer.agent.get('/api/listings').query({ search: `(a+)+$${'a'.repeat(40)}!` });
    assert.equal(slow.status, 200);
    assert.ok(Date.now() - t < 2000, 'regex input must not slow the server down');
  });

  it('prototype-pollution keys are ignored', async () => {
    await buyer.agent
      .post('/api/complaints')
      .set('Content-Type', 'application/json')
      .send('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"category":"system","subject":"Test","description":"Testing prototype keys here."}');
    assert.equal({}.polluted, undefined);
    assert.equal(Object.prototype.polluted, undefined);
  });
});

describe('scripts in sign-up fields', () => {
  it('a script or HTML in the name or e-mail is refused; only a real e-mail address is accepted', async () => {
    const base = { name: 'Rahim Uddin', email: 'rahim@example.com', password: 'Passw0rdOK', confirmPassword: 'Passw0rdOK', universityRegNumber: '241-35-099', department: 'CSE', batch: '42' };
    const bad = [
      { name: '<script>alert(1)</script>' },
      { name: '<img src=x onerror=alert(1)>' },
      { email: '<script>alert(1)</script>@x.com' },
      { email: '"><svg onload=alert(1)>@example.com' },
      { email: 'not-an-email' },
    ];
    for (const over of bad) {
      let form = request(app).post('/api/auth/register');
      for (const [k, v] of Object.entries({ ...base, ...over })) form = form.field(k, v);
      const res = await form.attach('idCard', jpg(), { filename: 'id.jpg', contentType: 'image/jpeg' });
      assert.equal(res.status, 400, `${JSON.stringify(over)} -> ${res.status}`);
    }
    assert.equal(await User.exists({ email: 'rahim@example.com' }), null);
  });
});

describe('only photos can be uploaded', () => {
  const tryUpload = async (buffer, filename, contentType) => {
    let form = seller.agent.post('/api/listings');
    for (const [k, v] of Object.entries({ title: 'Desk lamp', description: 'Works well, white colour.', category, listingType: 'donate', condition: 'new' })) form = form.field(k, v);
    return form.attach('images', buffer, { filename, contentType });
  };

  it('text, HTML, SVG, PDF and programs are refused, even when renamed to .jpg / .png', async () => {
    const cases = [
      [Buffer.from('just some text, not a photo at all'), 'notes.png', 'image/png'],
      [Buffer.from('<html><script>alert(1)</script></html>'), 'page.jpg', 'image/jpeg'],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'pic.svg', 'image/svg+xml'],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'pic.png', 'image/png'],
      [Buffer.from('%PDF-1.7\n1 0 obj<<>>endobj'), 'doc.png', 'image/png'],
      [Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]), 'program.jpg', 'image/jpeg'],
      [Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;'), 'anim.gif', 'image/gif'],
    ];
    const before = await Listing.countDocuments();
    for (const [buffer, filename, type] of cases) {
      const res = await tryUpload(buffer, filename, type);
      assert.equal(res.status, 400, `${filename} (${type}) -> ${res.status}`);
      assert.ok(res.body.errors && res.body.errors.images, `${filename}: refused because of the file - ${JSON.stringify(res.body)}`);
    }
    assert.equal(await Listing.countDocuments(), before);
  });

  it('a file that only STARTS like a photo is refused (header followed by anything else)', async () => {
    const fakeJpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.from('<html><script>alert(1)</script></html>'), Buffer.alloc(300, 7)]);
    const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('MZ program code'), Buffer.alloc(300, 9)]);
    for (const [buffer, name, type] of [[fakeJpg, 'photo.jpg', 'image/jpeg'], [fakePng, 'photo.png', 'image/png']]) {
      const res = await tryUpload(buffer, name, type);
      assert.equal(res.status, 400, name);
      assert.equal(res.body.errors.images, 'One of the files is not a valid JPG or PNG image.', name);
    }
    assert.equal((await tryUpload(jpg(), 'photo.jpg', 'image/jpeg')).status, 201); // a real photo with the same form works
    // ID cards and profile photos go through the same check
    assert.equal((await seller.agent.post('/api/profile/avatar').attach('avatar', fakeJpg, { filename: 'me.jpg', contentType: 'image/jpeg' })).status, 400);
  });

  it('a real photo with something hidden after it is stored as a clean copy, without the hidden part', async () => {
    const { readStoredFile } = require('../src/utils/fileStore');
    const hidden = Buffer.concat([jpg(), Buffer.from('<html><script>alert(1)</script></html>')]);
    const res = await tryUpload(hidden, 'photo.jpg', 'image/jpeg');
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [name] = (await Listing.findById(res.body.data.listing.id).lean()).images;
    const stored = await readStoredFile('listings', name);
    assert.ok(stored && stored.length > 0);
    assert.ok(!stored.includes(Buffer.from('<script>')), 'the hidden HTML must be gone');
  });

  it("phone photos lose their hidden location (GPS) and camera data", async () => {
    const sharp = require('sharp');
    const { readStoredFile } = require('../src/utils/fileStore');
    const withGps = await sharp({ create: { width: 32, height: 24, channels: 3, background: { r: 200, g: 100, b: 50 } } })
      .jpeg()
      .withExif({ IFD0: { Make: 'PhoneMaker', Model: 'Phone 15' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '23/1 52/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '90/1 19/1 0/1' } })
      .toBuffer();
    assert.ok((await sharp(withGps).metadata()).exif, 'the test photo carries EXIF data');

    const res = await tryUpload(withGps, 'phone.jpg', 'image/jpeg');
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [name] = (await Listing.findById(res.body.data.listing.id).lean()).images;
    const meta = await sharp(await readStoredFile('listings', name)).metadata();
    assert.equal(meta.exif, undefined, 'no EXIF (GPS / camera) data is stored');
    assert.equal(meta.width, 32);
  });
});
