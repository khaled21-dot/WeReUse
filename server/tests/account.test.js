/**
 * Integration tests for: forgot password, admins trading in the marketplace (through their linked
 * marketplace account), and the pickup map (spots with coordinates, search, place search).
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_account_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'false';
process.env.DEMO_STARTING_BALANCE = '1000';
process.env.MONGODB_URI = process.env.MONGODB_ACCOUNT_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_account_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-account-test-storage-${process.pid}`);

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const Admin = require('../src/models/Admin');
const ChatKey = require('../src/models/ChatKey');
const Notification = require('../src/models/Notification');
const geocoder = require('../src/utils/geocoder');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { lastCodeFor, outbox } = require('../src/utils/mailer');
const { _test: mapTest } = require('../src/controllers/mapController');

const jpg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(300, 7)]);
const b64 = (n) => crypto.randomBytes(n).toString('base64');

let admin;
let category;
let seller, buyer;

async function makeStudent(key, n) {
  const agent = request.agent(app);
  const email = `${key}@example.com`;
  const form = agent.post('/api/auth/register');
  const fields = {
    name: `Student ${key}`,
    email,
    password: 'Passw0rdOK',
    confirmPassword: 'Passw0rdOK',
    universityRegNumber: `241-35-${String(n).padStart(3, '0')}`,
    department: 'CSE',
    batch: '42',
  };
  for (const [k, v] of Object.entries(fields)) form.field(k, v);
  form.attach('idCard', jpg(), { filename: 'id.jpg', contentType: 'image/jpeg' });
  assert.equal((await form).status, 202);
  const res = await agent.post('/api/auth/verify-email').send({ email, code: lastCodeFor(email) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.data.user.id;
  assert.equal((await admin.agent.patch(`/api/admin/verifications/${id}/approve`)).status, 200);
  return { agent, id, email };
}

async function postItem(agent, over = {}) {
  const fields = { title: 'Desk lamp', description: 'Bright LED desk lamp, works perfectly.', category, listingType: 'sell', price: '300', condition: 'new', ...over };
  let req = agent.post('/api/listings');
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  const res = await req.attach('images', jpg(), { filename: 'p.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.listing;
}

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User, Admin, ChatKey, Notification].map((m) => m.init()));

  const adminFile = await saveIdCard(createPlaceholderIdCard(), 'png');
  const doc = await Admin.create({
    name: 'Test Admin',
    email: 'admin@example.com',
    phone: '01712345678',
    passwordHash: await Admin.hashPassword('Admin@12345'),
    universityRegNumber: 'ADMIN-0001',
    idCardImageUrl: adminFile,
  });
  const agent = request.agent(app);
  assert.equal((await agent.post('/api/auth/login').send({ email: 'admin@example.com', password: 'Admin@12345' })).status, 200);
  admin = { agent, id: String(doc._id) };
  category = (await admin.agent.post('/api/admin/categories').send({ name: 'Electronics', isActive: true })).body.data.category.id;

  seller = await makeStudent('seller', 1);
  buyer = await makeStudent('buyer', 2);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('forgot password', () => {
  it('answers the same for unknown addresses (no account discovery) and sends no e-mail', async () => {
    const before = outbox.length;
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
    assert.equal(res.status, 200);
    assert.match(res.body.message, /If an account uses/);
    assert.equal(outbox.length, before);
  });

  it('a wrong code is refused and counted; the right code sets the new password and logs out other devices', async () => {
    await ChatKey.create({ user: buyer.id, keyId: crypto.randomUUID(), publicKey: b64(91), wrapped: { ct: b64(150), iv: b64(12), salt: b64(16), iterations: 310000 } });

    const res = await request(app).post('/api/auth/forgot-password').send({ email: buyer.email });
    assert.equal(res.status, 200);
    const code = lastCodeFor(buyer.email);
    assert.match(outbox[outbox.length - 1].subject, /Reset your WeReUse password/);

    const wrong = await request(app)
      .post('/api/auth/reset-password')
      .send({ email: buyer.email, code: code === '000000' ? '111111' : '000000', newPassword: 'Brandnew123', confirmPassword: 'Brandnew123' });
    assert.equal(wrong.status, 400);
    assert.match(wrong.body.errors.code, /4 attempts left/);

    const weak = await request(app).post('/api/auth/reset-password').send({ email: buyer.email, code, newPassword: 'short', confirmPassword: 'short' });
    assert.equal(weak.status, 400);
    assert.ok(weak.body.errors.newPassword);

    await new Promise((r) => setTimeout(r, 1100)); // sessions are compared to the reset time in whole seconds
    const ok = await request(app).post('/api/auth/reset-password').send({ email: buyer.email, code, newPassword: 'Brandnew123', confirmPassword: 'Brandnew123' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));

    // the old session ends, the old password stops working, the new one works
    assert.equal((await buyer.agent.get('/api/auth/me')).status, 401);
    assert.equal((await request(app).post('/api/auth/login').send({ email: buyer.email, password: 'Passw0rdOK' })).status, 401);
    const login = await buyer.agent.post('/api/auth/login').send({ email: buyer.email, password: 'Brandnew123' });
    assert.equal(login.status, 200);

    // the code is used up
    const again = await request(app).post('/api/auth/reset-password').send({ email: buyer.email, code, newPassword: 'Another123', confirmPassword: 'Another123' });
    assert.equal(again.status, 400);

    // chat keys were locked with the old password: they are retired
    const keys = await ChatKey.find({ user: buyer.id }).lean();
    assert.ok(keys.every((k) => k.locked && !k.active));
  });

  it('stops guessing after 5 wrong codes', async () => {
    await User.updateOne({ _id: seller.id }, { $set: { 'passwordReset.sentAt': null } });
    await request(app).post('/api/auth/forgot-password').send({ email: seller.email });
    const code = lastCodeFor(seller.email);
    const bad = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      await request(app).post('/api/auth/reset-password').send({ email: seller.email, code: bad, newPassword: 'Brandnew123', confirmPassword: 'Brandnew123' });
    }
    const blocked = await request(app).post('/api/auth/reset-password').send({ email: seller.email, code, newPassword: 'Brandnew123', confirmPassword: 'Brandnew123' });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.code, 'TOO_MANY_ATTEMPTS');
  });

  it('works for admins too', async () => {
    await request(app).post('/api/auth/forgot-password').send({ email: 'admin@example.com' });
    const code = lastCodeFor('admin@example.com');
    const ok = await request(app).post('/api/auth/reset-password').send({ email: 'admin@example.com', code, newPassword: 'Admin@54321', confirmPassword: 'Admin@54321' });
    assert.equal(ok.status, 200);
    assert.equal((await admin.agent.post('/api/auth/login').send({ email: 'admin@example.com', password: 'Admin@54321' })).status, 200);
  });
});

describe('admins in the marketplace', () => {
  it('an admin sells, exchanges or donates through one linked marketplace account', async () => {
    const sale = await postItem(admin.agent, { title: 'Lab coat' });
    const donation = await postItem(admin.agent, { title: 'Old notes', listingType: 'donate', price: '' });
    const exchange = await postItem(admin.agent, { title: 'Chess set', listingType: 'exchange', price: '', exchangeFor: 'A football' });
    assert.equal(new Set([sale.seller.id, donation.seller.id, exchange.seller.id]).size, 1);
    assert.equal(sale.seller.isAdmin, true);

    // the linked account never shows up as a student in the admin's own lists
    const stats = await admin.agent.get('/api/admin/stats');
    assert.equal(stats.body.data.stats.verified, 2);
    const queue = await admin.agent.get('/api/admin/verifications?status=all');
    assert.ok(queue.body.data.users.every((u) => !u.isStaff));
    // and it cannot be logged in to, reset or blocked
    const staff = await User.findById(sale.seller.id).lean();
    const res = await request(app).post('/api/auth/forgot-password').send({ email: staff.email });
    assert.equal(res.status, 200);
    assert.equal(lastCodeFor(staff.email), null);
    const block = await admin.agent.post(`/api/admin/users/${sale.seller.id}/moderate`).send({ action: 'ban', reason: 'test reason here' });
    assert.equal(block.body.code, 'STAFF_ACCOUNT');
  });

  it('a student buys from an admin; the admin is notified on their own bell', async () => {
    const item = await postItem(admin.agent, { title: 'Router', price: '250' });
    const res = await buyer.agent.post('/api/orders').send({ listingId: item.id, expectedAmount: 250, customPickup: { label: 'Admin office', details: '' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const wallet = await admin.agent.get('/api/wallet');
    assert.equal(wallet.body.data.balance, 1250);
    const bell = await admin.agent.get('/api/notifications');
    assert.ok(bell.body.data.notifications.some((n) => n.type === 'order' && /bought "Router"/.test(n.message)));
  });

  it('an admin buys a student\'s item with their demo wallet', async () => {
    const item = await postItem(seller.agent, { title: 'Monitor', price: '400' });
    const res = await admin.agent.post('/api/orders').send({ listingId: item.id, expectedAmount: 400, customPickup: { label: 'Library', details: '' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.order.myRole, 'buyer');
    const orders = await admin.agent.get('/api/orders?role=buying');
    assert.equal(orders.body.data.orders.length, 1);
    assert.equal((await admin.agent.get('/api/wallet')).body.data.balance, 850);
  });
});

describe('pickup map', () => {
  it('saves a spot with its exact coordinates (rounded to ~10 cm), only inside Bangladesh', async () => {
    let res = await seller.agent.post('/api/profile/pickup-locations').send({
      label: 'DIU main gate',
      details: 'Next to the guard room',
      lat: 23.8768231234,
      lng: 90.3205689876,
      accuracy: 6.44,
      address: 'Daffodil Smart City, Ashulia, Dhaka',
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const spot = res.body.data.pickupLocations[0];
    assert.equal(spot.lat, 23.876823);
    assert.equal(spot.lng, 90.320569);
    assert.equal(spot.accuracy, 6.4);

    res = await seller.agent.post('/api/profile/pickup-locations').send({ label: 'Somewhere far', lat: 51.5, lng: -0.12 });
    assert.equal(res.status, 400);
    assert.match(res.body.errors.lat, /Bangladesh/);
    res = await seller.agent.post('/api/profile/pickup-locations').send({ label: 'Half a spot', lat: 23.8 });
    assert.equal(res.status, 400);

    // a spot without a pin still works (the map is optional)
    assert.equal((await seller.agent.post('/api/profile/pickup-locations').send({ label: 'Cafeteria' })).status, 201);
  });

  it('finds shared spots by name, by the student\'s name and by distance', async () => {
    await buyer.agent.post('/api/profile/pickup-locations').send({ label: 'Dhanmondi 27 bus stop', lat: 23.7561, lng: 90.3742 });

    let res = await admin.agent.get('/api/map/pickup-spots?q=main gate');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.spots.map((s) => s.label), ['DIU main gate']);
    assert.equal(res.body.data.spots[0].owner.name, 'Student seller');
    assert.equal(res.body.data.spots[0].owner.email, undefined);

    res = await buyer.agent.get('/api/map/pickup-spots?q=student seller');
    assert.ok(res.body.data.spots.every((s) => s.owner.id === seller.id));

    // near Dhanmondi, 5 km: only the bus stop (DIU is ~17 km away)
    res = await buyer.agent.get('/api/map/pickup-spots?lat=23.7465&lng=90.3760&radiusKm=5');
    assert.deepEqual(res.body.data.spots.map((s) => s.label), ['Dhanmondi 27 bus stop']);
    assert.ok(res.body.data.spots[0].distanceKm < 2);

    res = await buyer.agent.get('/api/map/pickup-spots?lat=23.7465&lng=90.3760&radiusKm=50');
    assert.deepEqual(res.body.data.spots.map((s) => s.label), ['Dhanmondi 27 bus stop', 'DIU main gate']); // nearest first
    assert.equal((await request(app).get('/api/map/pickup-spots')).status, 401);
  });

  it('a buyer can suggest a pinned meeting place; the chat gets a map link', async () => {
    const item = await postItem(seller.agent, { title: 'Keyboard', price: '200' });
    const res = await buyer.agent.post('/api/orders').send({
      listingId: item.id,
      expectedAmount: 200,
      customPickup: { label: 'Bashundhara gate', lat: 23.8193, lng: 90.4526, address: 'Bashundhara R/A, Dhaka' },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.order.pickupLocation.lat, 23.8193);
    const note = await Notification.findOne({ userId: seller.id, type: 'order', relatedId: res.body.data.order.id }).lean();
    assert.match(note.message, /openstreetmap\.org\/\?mlat=23\.8193&mlon=90\.4526/);
  });

  it('searches places in Bangladesh through the server, politely (cached), and copes with an outage', async () => {
    const calls = [];
    geocoder._setFetcher(async (url) => {
      calls.push(String(url));
      return { ok: true, json: async () => [{ name: 'Daffodil International University', display_name: 'Daffodil International University, Ashulia, Dhaka', lat: '23.8769', lon: '90.3206', type: 'university' }] };
    });
    let res = await buyer.agent.get('/api/map/geocode?q=daffodil');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.places[0].lat, 23.8769);
    assert.match(calls[0], /countrycodes=bd/);
    await buyer.agent.get('/api/map/geocode?q=daffodil');
    assert.equal(calls.length, 1, 'the second identical search comes from the cache');

    geocoder._setFetcher(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    res = await buyer.agent.get('/api/map/geocode?q=gulshan');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 'GEOCODER_UNAVAILABLE');

    assert.equal((await buyer.agent.get('/api/map/reverse?lat=51.5&lng=0')).status, 400); // outside Bangladesh
  });

  it('measures distances correctly', () => {
    // Dhaka (Shahbag) to Chattogram (GEC): about 213 km in a straight line
    const km = mapTest.distanceKm({ lat: 23.7383, lng: 90.3958 }, { lat: 22.3593, lng: 91.8218 });
    assert.ok(km > 205 && km < 220, String(km));
  });
});
