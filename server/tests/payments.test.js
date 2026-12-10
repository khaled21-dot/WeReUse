/**
 * Integration tests for the demo payment module: wallets, pickup locations, checkout / purchases
 * (direct and after negotiating in the chat), seller ratings, the complaint box and the admin tools.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_payments_test" database)
 */
process.env.NODE_ENV = 'test';
// These tests approve students by hand: no background ID-card OCR (even if server/.env turns it on)
process.env.AUTO_VERIFY = 'false';
process.env.MONGODB_URI = process.env.MONGODB_PAYMENTS_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_payments_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';
process.env.DEMO_STARTING_BALANCE = '1000';

const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-payments-test-storage-${process.pid}`);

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
const Rating = require('../src/models/Rating');
const WalletTransaction = require('../src/models/WalletTransaction');
const Complaint = require('../src/models/Complaint');
const Conversation = require('../src/models/Conversation');
const Message = require('../src/models/Message');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { lastCodeFor } = require('../src/utils/mailer');
const { loginAdmin } = require('./adminLogin');

const jpg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(300, 7)]);

let admin;
let category;
let seller, buyer, other, pending;

async function makeStudent(key, n, { verified = true } = {}) {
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
  if (verified) assert.equal((await admin.agent.patch(`/api/admin/verifications/${id}/approve`)).status, 200);
  return { agent, id, email };
}

async function postItem(agent, over = {}) {
  const fields = {
    title: 'Calculus textbook',
    description: 'Thomas Calculus, 14th edition, no markings inside.',
    category,
    listingType: 'sell',
    price: '450',
    condition: 'new',
    ...over,
  };
  let req = agent.post('/api/listings');
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  const res = await req.attach('images', jpg(), { filename: 'p.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.listing.id;
}

const balanceOf = async (id) => (await User.findById(id).select('walletBalance').lean()).walletBalance;

let library; // the seller's pickup location id

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User, Admin, Listing, Order, Rating, WalletTransaction, Complaint, Conversation, Message].map((m) => m.init()));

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
  assert.equal((await loginAdmin(agent, 'admin@example.com', 'Admin@12345')).status, 200);
  admin = { agent, id: String(doc._id) };

  const cat = await admin.agent.post('/api/admin/categories').send({ name: 'Books', isActive: true });
  category = cat.body.data.category.id;

  seller = await makeStudent('seller', 1);
  buyer = await makeStudent('buyer', 2);
  other = await makeStudent('other', 3);
  pending = await makeStudent('pending', 4, { verified: false });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('wallet', () => {
  it('new students start with the demo balance, recorded in their history', async () => {
    const res = await buyer.agent.get('/api/wallet');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.balance, 1000);
    assert.equal(res.body.data.transactions[0].type, 'welcome');
  });

  it('is for verified students and admins (their marketplace wallet)', async () => {
    assert.equal((await pending.agent.get('/api/wallet')).status, 403);
    const adminWallet = await admin.agent.get('/api/wallet');
    assert.equal(adminWallet.status, 200);
    assert.equal(adminWallet.body.data.balance, 1000);
    assert.equal((await request(app).get('/api/wallet')).status, 401);
  });
});

describe('pickup locations', () => {
  it('a seller can add and remove pickup spots (up to 5)', async () => {
    let res = await seller.agent.post('/api/profile/pickup-locations').send({ label: 'Library gate', details: 'Weekdays after 2pm' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    library = res.body.data.pickupLocations[0].id;

    for (let i = 2; i <= 5; i += 1) {
      assert.equal((await seller.agent.post('/api/profile/pickup-locations').send({ label: `Spot ${i}` })).status, 201);
    }
    res = await seller.agent.post('/api/profile/pickup-locations').send({ label: 'Too many' });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'TOO_MANY_LOCATIONS');

    const list = await seller.agent.get('/api/profile/pickup-locations');
    const spot5 = list.body.data.pickupLocations.find((p) => p.label === 'Spot 5');
    res = await seller.agent.delete(`/api/profile/pickup-locations/${spot5.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.pickupLocations.length, 4);
  });

  it('rejects an empty place name', async () => {
    const res = await seller.agent.post('/api/profile/pickup-locations').send({ label: '  ' });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.label);
  });
});

describe('buying directly ("Buy now")', () => {
  it('shows the checkout: price, balance and the seller’s pickup spots', async () => {
    const listingId = await postItem(seller.agent, { title: 'Desk lamp', price: '300' });
    const res = await buyer.agent.get('/api/orders/checkout').query({ listingId });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const c = res.body.data.checkout;
    assert.equal(c.amount, 300);
    assert.equal(c.balance, 1000);
    assert.equal(c.canAfford, true);
    assert.equal(c.negotiated, false);
    assert.equal(c.pickupLocations.length, 4);
  });

  it('moves the money, closes the item and records everything', async () => {
    const listingId = await postItem(seller.agent, { title: 'Bicycle bell', price: '200' });
    const before = { buyer: await balanceOf(buyer.id), seller: await balanceOf(seller.id) };

    const res = await buyer.agent.post('/api/orders').send({ listingId, pickupLocationId: library, expectedAmount: 200 });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.order.amount, 200);
    assert.equal(res.body.data.order.pickupLocation.label, 'Library gate');

    assert.equal(await balanceOf(buyer.id), before.buyer - 200);
    assert.equal(await balanceOf(seller.id), before.seller + 200);
    assert.equal((await Listing.findById(listingId)).status, 'closed');
    assert.equal(await WalletTransaction.countDocuments({ order: res.body.data.order.id }), 2);

    // it cannot be bought twice
    const again = await other.agent.post('/api/orders').send({ listingId, pickupLocationId: library, expectedAmount: 200 });
    assert.equal(again.status, 409);

    // and the seller cannot put a paid item up for sale again
    const reopen = await seller.agent.patch(`/api/listings/${listingId}/status`).send({ status: 'available' });
    assert.equal(reopen.status, 409);
    assert.equal(reopen.body.code, 'ALREADY_SOLD');
  });

  it('refuses when the balance is too low, without touching anything', async () => {
    const listingId = await postItem(seller.agent, { title: 'Gaming laptop', price: '90000' });
    const before = await balanceOf(other.id);
    const res = await other.agent.post('/api/orders').send({ listingId, pickupLocationId: library, expectedAmount: 90000 });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'INSUFFICIENT_BALANCE');
    assert.equal(await balanceOf(other.id), before);
    assert.equal((await Listing.findById(listingId)).status, 'available');
  });

  it('refuses a price that changed since the confirm screen, and unknown pickup spots', async () => {
    const listingId = await postItem(seller.agent, { title: 'Pen drive', price: '150' });
    let res = await buyer.agent.post('/api/orders').send({ listingId, pickupLocationId: library, expectedAmount: 100 });
    assert.equal(res.body.code, 'PRICE_CHANGED');
    res = await buyer.agent.post('/api/orders').send({ listingId, pickupLocationId: new mongoose.Types.ObjectId().toString(), expectedAmount: 150 });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.pickupLocationId);
  });

  it('cannot buy own items, exchange items, or as an unverified student', async () => {
    const own = await postItem(seller.agent, { title: 'My own thing', price: '100' });
    assert.equal((await seller.agent.post('/api/orders').send({ listingId: own, pickupLocationId: library, expectedAmount: 100 })).body.code, 'OWN_LISTING');

    const swap = await postItem(seller.agent, { title: 'Swap me', listingType: 'exchange', price: '' });
    assert.equal((await buyer.agent.get('/api/orders/checkout').query({ listingId: swap })).body.code, 'NOT_FOR_SALE');

    assert.equal((await pending.agent.post('/api/orders').send({ listingId: own, pickupLocationId: library, expectedAmount: 100 })).status, 403);
  });

  it('only one of two buyers paying at the same moment gets the item', async () => {
    const listingId = await postItem(seller.agent, { title: 'Last one', price: '100' });
    const body = { listingId, pickupLocationId: library, expectedAmount: 100 };
    const results = await Promise.all([buyer.agent.post('/api/orders').send(body), other.agent.post('/api/orders').send(body)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(await Order.countDocuments({ listing: listingId }), 1);
  });
});

describe('pickup location of an item', () => {
  const spotsOf = async (agent) => (await agent.get('/api/profile/pickup-locations')).body.data.pickupLocations;

  it('the seller chooses where THIS item can be collected; checkout offers only those spots', async () => {
    const spots = await spotsOf(seller.agent);
    const gate = spots.find((p) => p.label === 'Library gate');
    const listingId = await postItem(seller.agent, { title: 'Table fan', price: '150', pickupSpots: JSON.stringify([gate.id]) });

    const view = await buyer.agent.get(`/api/listings/${listingId}`);
    assert.deepEqual(view.body.data.listing.pickupLocations.map((p) => p.label), ['Library gate']);
    assert.deepEqual(view.body.data.listing.pickupSpotIds, [], 'only the seller sees the raw choice');
    assert.deepEqual((await seller.agent.get(`/api/listings/${listingId}`)).body.data.listing.pickupSpotIds, [gate.id]);

    const c = (await buyer.agent.get('/api/orders/checkout').query({ listingId })).body.data.checkout;
    assert.deepEqual(c.pickupLocations.map((p) => p.id), [gate.id]);

    const elsewhere = spots.find((p) => p.label !== 'Library gate');
    const refused = await buyer.agent.post('/api/orders').send({ listingId, pickupLocationId: elsewhere.id, expectedAmount: 150 });
    assert.equal(refused.status, 400);
    assert.ok(refused.body.errors.pickupLocationId);
    const paid = await buyer.agent.post('/api/orders').send({ listingId, pickupLocationId: gate.id, expectedAmount: 150 });
    assert.equal(paid.status, 201, JSON.stringify(paid.body));
    assert.equal(paid.body.data.order.pickupLocation.label, 'Library gate');
  });

  it('no choice = all of the seller’s spots', async () => {
    const listingId = await postItem(seller.agent, { title: 'Water bottle', price: '60' });
    const view = await buyer.agent.get(`/api/listings/${listingId}`);
    assert.equal(view.body.data.listing.pickupLocations.length, (await spotsOf(seller.agent)).length);
  });

  it('only the seller’s own spots can be chosen', async () => {
    const theirs = await other.agent.post('/api/profile/pickup-locations').send({ label: 'Other student spot' });
    const foreign = theirs.body.data.pickupLocations[0].id;
    let req = seller.agent.post('/api/listings');
    const fields = { title: 'Pencil box', description: 'A plastic pencil box, like new.', category, listingType: 'sell', price: '40', condition: 'new', pickupSpots: JSON.stringify([foreign]) };
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    const res = await req.attach('images', jpg(), { filename: 'p.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.pickupSpots);
    // garbage is refused too
    let bad = seller.agent.post('/api/listings');
    for (const [k, v] of Object.entries({ ...fields, pickupSpots: '["not-an-id"]' })) bad = bad.field(k, v);
    assert.equal((await bad.attach('images', jpg(), { filename: 'p.jpg', contentType: 'image/jpeg' })).status, 400);
  });

  it('editing can change the spots; leaving the field out keeps them', async () => {
    const spots = await spotsOf(seller.agent);
    const listingId = await postItem(seller.agent, { title: 'Chess set', price: '120', pickupSpots: JSON.stringify([spots[0].id]) });
    const imgs = (await Listing.findById(listingId).lean()).images;
    const base = { title: 'Chess set', description: 'Wooden chess set, all pieces.', category, listingType: 'sell', price: '120', condition: 'new', keepImages: JSON.stringify(imgs) };
    const patch = (extra) => {
      let req = seller.agent.patch(`/api/listings/${listingId}`);
      for (const [k, v] of Object.entries({ ...base, ...extra })) req = req.field(k, v);
      return req;
    };
    let res = await patch({ pickupSpots: JSON.stringify([spots[1].id, spots[2].id]) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.listing.pickupSpotIds, [spots[1].id, spots[2].id]);
    res = await patch({});
    assert.deepEqual(res.body.data.listing.pickupSpotIds, [spots[1].id, spots[2].id]);
    res = await patch({ pickupSpots: '[]' });
    assert.deepEqual(res.body.data.listing.pickupSpotIds, []);
  });

  it('students who are not verified yet do not see the spots', async () => {
    const listingId = await postItem(seller.agent, { title: 'Umbrella', price: '90' });
    const res = await pending.agent.get(`/api/listings/${listingId}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.listing.pickupLocations, []);
  });
});

describe('paying after negotiating in the chat', () => {
  it('uses the accepted offer price and posts a line in the conversation', async () => {
    const listingId = await postItem(seller.agent, { title: 'Headphones', price: '500' });
    const conv = await buyer.agent.post('/api/conversations').send({ listingId });
    const conversationId = conv.body.data.conversation.id;

    const offer = await buyer.agent.post(`/api/conversations/${conversationId}/messages`).send({ offer: { kind: 'price', amount: 380 } });
    assert.equal(offer.status, 201);
    const accepted = await seller.agent.patch(`/api/conversations/${conversationId}/messages/${offer.body.data.message.id}/offer`).send({ action: 'accept' });
    assert.equal(accepted.status, 200);

    const checkout = await buyer.agent.get('/api/orders/checkout').query({ listingId, conversationId });
    assert.equal(checkout.body.data.checkout.amount, 380);
    assert.equal(checkout.body.data.checkout.negotiated, true);

    const sellerBefore = await balanceOf(seller.id);
    const paid = await buyer.agent.post('/api/orders').send({ listingId, conversationId, pickupLocationId: library, expectedAmount: 380 });
    assert.equal(paid.status, 201, JSON.stringify(paid.body));
    assert.equal(paid.body.data.order.source, 'chat');
    assert.equal(paid.body.data.order.negotiated, true);
    assert.equal(await balanceOf(seller.id), sellerBefore + 380);

    const lastLine = await Message.findOne({ conversation: conversationId, type: 'system' }).sort({ _id: -1 }).lean();
    assert.match(lastLine.text, /paid ৳380/);

    const view = await seller.agent.get(`/api/conversations/${conversationId}`);
    assert.equal(view.body.data.conversation.order.amount, 380);
  });

  it('refuses a conversation that is not the buyer’s own', async () => {
    const listingId = await postItem(seller.agent, { title: 'Mouse', price: '120' });
    const conv = await buyer.agent.post('/api/conversations').send({ listingId });
    const res = await other.agent.get('/api/orders/checkout').query({ listingId, conversationId: conv.body.data.conversation.id });
    assert.equal(res.status, 404);
  });
});

describe('rating the seller', () => {
  it('the buyer rates once per purchase and the seller average updates', async () => {
    const orders = await buyer.agent.get('/api/orders').query({ role: 'buying' });
    assert.ok(orders.body.data.orders.length >= 2);
    const [first, second] = orders.body.data.orders;

    let res = await buyer.agent.post(`/api/orders/${first.id}/rating`).send({ stars: 5, comment: 'Great seller' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    res = await buyer.agent.post(`/api/orders/${first.id}/rating`).send({ stars: 1 });
    assert.equal(res.body.code, 'ALREADY_RATED');
    res = await buyer.agent.post(`/api/orders/${second.id}/rating`).send({ stars: 4 });
    assert.equal(res.status, 201);

    const summary = await buyer.agent.get(`/api/ratings/seller/${seller.id}`);
    assert.equal(summary.body.data.summary.average, 4.5);
    assert.equal(summary.body.data.summary.count, 2);
    assert.equal(summary.body.data.ratings.length, 2);
  });

  it('only the buyer may rate, with 1-5 stars', async () => {
    const sales = await seller.agent.get('/api/orders').query({ role: 'selling' });
    const id = sales.body.data.orders[0].id;
    assert.equal((await seller.agent.post(`/api/orders/${id}/rating`).send({ stars: 5 })).status, 404);
    assert.equal((await buyer.agent.post(`/api/orders/${id}/rating`).send({ stars: 6 })).status, 400);
  });
});

describe('admin: demo wallets', () => {
  it('adds and removes demo balance, never below zero', async () => {
    const start = await balanceOf(other.id);
    let res = await admin.agent.post(`/api/admin/wallets/${other.id}/adjust`).send({ type: 'credit', amount: 2500, note: 'Demo top-up' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.balance, start + 2500);

    res = await admin.agent.post(`/api/admin/wallets/${other.id}/adjust`).send({ type: 'debit', amount: 500 });
    assert.equal(res.body.data.balance, start + 2000);

    res = await admin.agent.post(`/api/admin/wallets/${other.id}/adjust`).send({ type: 'debit', amount: 999999 });
    assert.equal(res.status, 409);
    assert.equal(await balanceOf(other.id), start + 2000);

    const history = await admin.agent.get(`/api/admin/wallets/${other.id}/transactions`);
    assert.deepEqual(history.body.data.transactions.slice(0, 2).map((t) => t.type), ['admin_debit', 'admin_credit']);
  });

  it('lists and searches students with their balances', async () => {
    const res = await admin.agent.get('/api/admin/wallets').query({ search: 'buyer' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.users.length, 1);
    assert.equal(typeof res.body.data.users[0].walletBalance, 'number');
  });

  it('is admin-only', async () => {
    assert.equal((await buyer.agent.post(`/api/admin/wallets/${buyer.id}/adjust`).send({ type: 'credit', amount: 100 })).status, 403);
  });
});

describe('complaint box', () => {
  let complaintId;

  it('a student (even unverified) can send a complaint, optionally about one of their orders', async () => {
    const orders = await buyer.agent.get('/api/orders');
    let res = await buyer.agent.post('/api/complaints').send({
      category: 'scam',
      subject: 'Item not as described',
      description: 'The seller never showed up at the pickup location and stopped replying.',
      orderId: orders.body.data.orders[0].id,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    complaintId = res.body.data.complaint.id;

    res = await pending.agent.post('/api/complaints').send({
      category: 'technical',
      subject: 'Cannot upload ID',
      description: 'The upload button does nothing when I choose my ID photo.',
    });
    assert.equal(res.status, 201);
  });

  it('cannot attach someone else’s order, and checks the text', async () => {
    const orders = await buyer.agent.get('/api/orders');
    let res = await pending.agent.post('/api/complaints').send({
      category: 'scam',
      subject: 'Something else',
      description: 'This is a long enough description of the problem.',
      orderId: orders.body.data.orders[0].id,
    });
    assert.equal(res.status, 400);
    res = await buyer.agent.post('/api/complaints').send({ category: 'scam', subject: 'Hi', description: 'short' });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.subject && res.body.errors.description);
  });

  it('admins see complaints and respond; the student sees the answer', async () => {
    let res = await admin.agent.get('/api/admin/complaints').query({ status: 'open' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.counts.open, 2);

    res = await admin.agent.patch(`/api/admin/complaints/${complaintId}`).send({ status: 'resolved', adminResponse: 'We refunded you.' });
    assert.equal(res.status, 200, JSON.stringify(res.body));

    const mine = await buyer.agent.get('/api/complaints/mine');
    assert.equal(mine.body.data.complaints[0].status, 'resolved');
    assert.equal(mine.body.data.complaints[0].adminResponse, 'We refunded you.');
    assert.equal((await buyer.agent.get('/api/admin/complaints')).status, 403);
  });
});

describe('buyer-suggested meeting place (seller has no pickup spots)', () => {
  it('lets the buyer pay and suggest a place; the order and chat say so', async () => {
    const lonely = await makeStudent('nospots', 20);
    const listingId = await postItem(lonely.agent, { title: 'Monitor', price: '100' });

    const checkout = await buyer.agent.get('/api/orders/checkout').query({ listingId });
    assert.equal(checkout.body.data.checkout.pickupLocations.length, 0);

    let res = await buyer.agent.post('/api/orders').send({ listingId, expectedAmount: 100 });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.pickupLocationId);

    res = await buyer.agent.post('/api/orders').send({ listingId, expectedAmount: 100, customPickup: { label: 'Main gate', details: 'Tomorrow 3pm' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.order.pickupLocation, { label: 'Main gate', details: 'Tomorrow 3pm', suggestedByBuyer: true, lat: null, lng: null, address: '' });
  });
});

describe('editing an item', () => {
  const edit = (agent, id, fields, { keep = [], photos = 0 } = {}) => {
    let req = agent.patch(`/api/listings/${id}`);
    const all = { title: 'Edited title', description: 'An edited description of the item.', category, listingType: 'sell', price: '250', condition: 'new', ...fields };
    for (const [k, v] of Object.entries(all)) req = req.field(k, v);
    req = req.field('keepImages', JSON.stringify(keep));
    for (let i = 0; i < photos; i += 1) req = req.attach('images', jpg(), { filename: `n${i}.jpg`, contentType: 'image/jpeg' });
    return req;
  };

  it('the owner changes text, price and photos', async () => {
    const id = await postItem(seller.agent, { title: 'Old title', price: '200' });
    const before = await Listing.findById(id).lean();

    const res = await edit(seller.agent, id, { price: '250' }, { keep: before.images, photos: 1 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.listing.title, 'Edited title');
    assert.equal(res.body.data.listing.price, 250);
    assert.equal(res.body.data.listing.images.length, 2);
    assert.equal(res.body.data.listing.images[0], before.images[0]);

    // removing every photo is refused
    const none = await edit(seller.agent, id, {}, { keep: [] });
    assert.equal(none.status, 400);
    assert.ok(none.body.errors.images);
  });

  it('only the owner may edit, and not after it was paid for', async () => {
    const id = await postItem(seller.agent, { title: 'Sold soon', price: '50' });
    const imgs = (await Listing.findById(id).lean()).images;
    assert.equal((await edit(buyer.agent, id, {}, { keep: imgs })).status, 404);

    await buyer.agent.post('/api/orders').send({ listingId: id, pickupLocationId: library, expectedAmount: 50 });
    const res = await edit(seller.agent, id, {}, { keep: imgs });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'ALREADY_SOLD');
  });

  it('cannot keep photos that belong to another item', async () => {
    const mine = await postItem(seller.agent, { title: 'Mine' });
    const theirs = await postItem(other.agent, { title: 'Theirs' });
    const foreign = (await Listing.findById(theirs).lean()).images;
    const res = await edit(seller.agent, mine, {}, { keep: foreign });
    assert.equal(res.status, 400); // the foreign names are ignored, so no photos are left
  });
});

describe('ReUse AI price checks', () => {
  it('a buyer sees a fair range and a verdict for an item for sale', async () => {
    const cheap = await postItem(seller.agent, { title: 'Dell laptop core i5', price: '1000', condition: 'good', usedValue: '1', usedUnit: 'years' });
    let res = await buyer.agent.get(`/api/ai/listings/${cheap}/price-check`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const e = res.body.data.estimate;
    assert.equal(e.assistant, 'ReUse AI');
    assert.ok(e.low < e.typical && e.typical < e.high);
    assert.equal(e.verdict, 'suspicious'); // ৳1000 for a laptop is far too cheap

    const pricey = await postItem(seller.agent, { title: 'Casio fx-991ES calculator', price: '9000', condition: 'good', usedValue: '6', usedUnit: 'months' });
    res = await buyer.agent.get(`/api/ai/listings/${pricey}/price-check`);
    assert.equal(res.body.data.estimate.verdict, 'high');
    assert.ok(res.body.data.estimate.suggestedOffer < 9000);
  });

  it('a seller asks for a price suggestion while writing a listing', async () => {
    const res = await seller.agent.post('/api/ai/price-estimate').send({ title: 'Samsung monitor 24 inch', category, condition: 'like_new', usedValue: 4, usedUnit: 'months' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.estimate.typical > 3000);
    assert.equal((await seller.agent.post('/api/ai/price-estimate').send({ title: 'x', condition: 'bad' })).status, 400);
    assert.equal((await pending.agent.post('/api/ai/price-estimate').send({ title: 'Mouse', condition: 'good' })).status, 403);
  });

  it('only items for sale; admins can see and retrain the model', async () => {
    const swap = await postItem(seller.agent, { title: 'Swap book', listingType: 'exchange', price: '' });
    assert.equal((await buyer.agent.get(`/api/ai/listings/${swap}/price-check`)).body.code, 'NOT_FOR_SALE');

    assert.equal((await buyer.agent.get('/api/ai/model')).status, 403);
    const res = await admin.agent.post('/api/ai/model/retrain');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.model.training.realSales >= 1); // learned from the sales made in these tests
  });
});
