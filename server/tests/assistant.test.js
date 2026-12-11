/**
 * WeReUse AI Assistant chat (the floating button): understanding a message (pure) and the
 * POST /api/ai/assistant endpoint - finding items from a description, answering questions, and only ever
 * showing what the browse page would show.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_assistant_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'false';
process.env.MONGODB_URI = process.env.MONGODB_ASSISTANT_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_assistant_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-assistant-test-storage-${process.pid}`);

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const Category = require('../src/models/Category');
const Listing = require('../src/models/Listing');
const AssistantMessage = require('../src/models/AssistantMessage');
const { deleteStudentCompletely } = require('../src/utils/accountCleanup');
const { lastCodeFor } = require('../src/utils/mailer');
const { understand, parsePrice, browseLink } = require('../src/ai/chatAssistant');
const { jpg } = require('./images');

const CATS = [
  { id: 'c1', name: 'Electronics' },
  { id: 'c2', name: 'Books' },
];

describe('understanding a message (no database)', () => {
  const plan = (m) => understand(m, { categories: CATS });

  it('reads prices in the ways students write them', () => {
    assert.deepEqual(parsePrice('laptop under 30k'), { maxPrice: 30000, raw: 'under 30k' });
    assert.equal(parsePrice('below ৳3,000').maxPrice, 3000);
    assert.deepEqual([parsePrice('between 1k and 3k').minPrice, parsePrice('between 1k and 3k').maxPrice], [1000, 3000]);
    assert.equal(parsePrice('over 500 taka').minPrice, 500);
    assert.deepEqual([parsePrice('around 8000 tk').minPrice, parsePrice('around 8000 tk').maxPrice], [6000, 10000]);
    assert.equal(parsePrice('phone 5000 tk').maxPrice, 5000);
    assert.deepEqual(parsePrice('a red bicycle'), {});
  });

  it('turns a description into a search', () => {
    const s = plan('Find a used laptop under 30k for coding').search;
    assert.deepEqual(s.keywords, ['laptop', 'coding']);
    assert.equal(s.maxPrice, 30000);
    assert.equal(s.type, 'sell');
    assert.ok(s.terms[0].includes('notebook'), 'synonyms are searched too');

    const free = plan('free books').search;
    assert.equal(free.type, 'donate');
    assert.equal(free.category.name, 'Books');
    assert.deepEqual(free.keywords, [], 'the category is the filter, not a title word');

    assert.deepEqual(plan('like new headphones').search.condition, ['new', 'like_new']);
    assert.equal(plan('cheapest table').search.sort, 'price_asc');
    assert.equal(plan('anyone selling a bike?').intent, 'search');
  });

  it('answers questions about WeReUse instead of searching', () => {
    const topic = (m) => {
      const p = plan(m);
      assert.equal(p.intent, 'help', m);
      return p.topic.id;
    };
    assert.equal(topic('How do I get verified?'), 'verify');
    assert.equal(topic('How does payment work?'), 'pay');
    assert.equal(topic('I want to sell my bike'), 'sell');
    assert.equal(topic('how much is my phone worth?'), 'price');
    assert.equal(topic('I was scammed by a seller'), 'report');
    assert.equal(topic('forgot my password'), 'password');
    assert.equal(topic('do you deliver?'), 'pickup');
    assert.equal(topic('what can you do?'), 'me');
    assert.equal(plan('hello').intent, 'greeting');
    assert.equal(plan('thanks!').intent, 'thanks');
  });

  it('builds the browse page link for the same search', () => {
    assert.equal(browseLink({ keywords: ['laptop'], maxPrice: 30000, type: 'sell', sort: 'relevance' }), '/listings?search=laptop&type=sell&maxPrice=30000');
    assert.equal(browseLink({ keywords: [], category: { id: 'c2' }, type: 'donate', sort: 'relevance' }), '/listings?category=c2&type=donate');
  });
});

// ---------------------------------------------------------------------------------------------------
// The endpoint
// ---------------------------------------------------------------------------------------------------
let seller;
let buyer;
let electronics;
let books;
let hiddenCat;

async function makeStudent(key, n, { verified = true } = {}) {
  const agent = request.agent(app);
  const email = `${key}@example.com`;
  const form = agent.post('/api/auth/register');
  const fields = {
    name: `${key[0].toUpperCase()}${key.slice(1)} Student`,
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
  if (verified) await User.updateOne({ _id: id }, { $set: { verificationStatus: 'verified' } });
  return { agent, id, email };
}

const item = (over) =>
  Listing.create({
    seller: seller.id,
    title: 'Item',
    description: 'A perfectly fine item for students.',
    category: electronics,
    listingType: 'sell',
    price: 1000,
    condition: 'good',
    images: ['x.jpg'],
    ...over,
  });

const ask = (agent, message) => agent.post('/api/ai/assistant').send({ message });

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), Category.init(), Listing.init(), AssistantMessage.init()]);

  electronics = (await Category.create({ name: 'Electronics', isActive: true }))._id;
  books = (await Category.create({ name: 'Books', isActive: true }))._id;
  hiddenCat = (await Category.create({ name: 'Old stuff', isActive: false }))._id;

  seller = await makeStudent('seller', 1);
  buyer = await makeStudent('buyer', 2);

  await item({ title: 'Dell Inspiron laptop', description: 'Core i5, 8 GB RAM, good for coding and classes.', price: 28000 });
  await item({ title: 'HP notebook', description: 'Light laptop with a new battery.', price: 45000 });
  await item({ title: 'Casio fx-991ES calculator', description: 'Scientific calculator for engineering exams.', price: 900, condition: 'like_new' });
  await item({ title: 'Calculus textbook', description: 'Thomas Calculus 14th edition, clean pages.', category: books, listingType: 'donate', price: null });
  await item({ title: 'Table lamp', description: 'LED desk lamp, warm light.', price: 350 });
  await item({ title: 'Gaming laptop', description: 'Sold already - should never be shown.', price: 20000, status: 'closed' });
  await item({ title: 'Lenovo laptop', description: 'In a disabled category - hidden from everyone.', category: hiddenCat, price: 15000 });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('POST /api/ai/assistant', () => {
  it('needs a login, and a short plain-text message', async () => {
    assert.equal((await request(app).post('/api/ai/assistant').send({ message: 'laptop' })).status, 401);
    assert.equal((await ask(buyer.agent, '')).status, 400);
    assert.equal((await ask(buyer.agent, 'x'.repeat(301))).status, 400);
    assert.equal((await buyer.agent.post('/api/ai/assistant').send({ message: { $ne: null } })).status, 400);
  });

  it('finds items from a description, best matches first, within the price limit', async () => {
    const res = await ask(buyer.agent, 'I need a laptop for coding under 30k');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const d = res.body.data;
    assert.equal(d.kind, 'search');
    const titles = d.listings.map((l) => l.title);
    assert.deepEqual(titles, ['Dell Inspiron laptop'], 'the HP is too expensive; closed and hidden items never appear');
    assert.match(d.reply, /1 item/);
    assert.equal(d.browseLink, '/listings?search=laptop&type=sell&maxPrice=30000');
    // only what the browse page shows: no seller email
    assert.equal(d.listings[0].seller.email, undefined);
  });

  it('finds items by a synonym and in the description', async () => {
    const titles = (await ask(buyer.agent, 'any notebook computers?')).body.data.listings.map((l) => l.title);
    assert.ok(titles.includes('HP notebook') && titles.includes('Dell Inspiron laptop'), titles.join(', '));
    assert.ok(!titles.includes('Gaming laptop') && !titles.includes('Lenovo laptop'));

    const calc = (await ask(buyer.agent, 'calculator for engineering')).body.data.listings;
    assert.deepEqual(calc.map((l) => l.title), ['Casio fx-991ES calculator'], 'not the Calculus textbook');
  });

  it('filters by type and category ("free books")', async () => {
    const d = (await ask(buyer.agent, 'free books')).body.data;
    assert.deepEqual(d.listings.map((l) => l.title), ['Calculus textbook']);
    assert.match(d.browseLink, /type=donate/);
  });

  it('says so when nothing matches, and never invents items', async () => {
    const d = (await ask(buyer.agent, 'a piano under 500')).body.data;
    assert.equal(d.total, 0);
    assert.deepEqual(d.listings, []);
    assert.match(d.reply, /could not find/);
  });

  it('answers questions with a link to the right page', async () => {
    const d = (await ask(buyer.agent, 'How do I get verified?')).body.data;
    assert.equal(d.kind, 'help');
    assert.match(d.reply, /ID card/);
    assert.equal(d.links[0].to, '/dashboard');
    // every link points inside WeReUse
    for (const m of ['how do I pay?', 'I was scammed', 'where do we meet?', 'what categories are there?']) {
      const links = (await ask(buyer.agent, m)).body.data.links;
      assert.ok(links.every((l) => /^\/[a-z]/.test(l.to)), m);
    }
    assert.match((await ask(buyer.agent, 'what categories are there?')).body.data.reply, /Books, Electronics/);
  });

  it('greets by the full name', async () => {
    const d = (await ask(buyer.agent, 'hi')).body.data;
    assert.equal(d.kind, 'greeting');
    assert.match(d.reply, /^Hi Buyer Student!/);
    assert.ok(d.suggestions.length > 0);
  });

  it('treats regular-expression characters as plain text', async () => {
    const res = await ask(buyer.agent, '.* (a+)+$ [laptop]');
    assert.equal(res.status, 200);
    assert.ok(res.body.data.listings.every((l) => /laptop/i.test(l.title + l.description)));
  });

  it('hides the items of suspended sellers, like browsing', async () => {
    await User.updateOne({ _id: seller.id }, { $set: { status: 'suspended' } });
    try {
      assert.equal((await ask(buyer.agent, 'laptop')).body.data.total, 0);
    } finally {
      await User.updateOne({ _id: seller.id }, { $set: { status: 'active' } });
    }
  });
});

describe('chat history (kept 7 days, then deleted automatically)', () => {
  let alice;
  let bob;
  const history = async (agent) => {
    const res = await agent.get('/api/ai/assistant/history');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data;
  };

  before(async () => {
    alice = await makeStudent('alice', 10);
    bob = await makeStudent('bob', 11);
  });

  it('needs a login', async () => {
    assert.equal((await request(app).get('/api/ai/assistant/history')).status, 401);
    assert.equal((await request(app).delete('/api/ai/assistant/history')).status, 401);
  });

  it('saves every question and answer, oldest first, with the items found', async () => {
    assert.deepEqual((await history(alice.agent)).messages, []);
    await ask(alice.agent, 'calculator for engineering');
    await ask(alice.agent, 'How do I get verified?');

    const d = await history(alice.agent);
    assert.equal(d.keepDays, 7);
    assert.deepEqual(
      d.messages.map((m) => [m.from, m.text.slice(0, 20)]),
      [
        ['me', 'calculator for engin'],
        ['ai', d.messages[1].text.slice(0, 20)],
        ['me', 'How do I get verifie'],
        ['ai', d.messages[3].text.slice(0, 20)],
      ]
    );
    assert.equal(d.messages[1].listings[0].title, 'Casio fx-991ES calculator');
    assert.equal(d.messages[3].kind, 'help');
    assert.equal(d.messages[3].links[0].to, '/dashboard');
    assert.ok(d.messages.every((m) => m.id && m.createdAt));
  });

  it('is private: each account sees only its own chat (there is no id to change in the address)', async () => {
    await ask(bob.agent, 'laptop');
    const bobs = (await history(bob.agent)).messages;
    assert.deepEqual(bobs.map((m) => m.text).filter((t) => t === 'laptop'), ['laptop']);
    assert.ok(!bobs.some((m) => /calculator|verified/.test(m.text)));
    assert.ok(!(await history(alice.agent)).messages.some((m) => m.text === 'laptop'));
  });

  it('never shows an item from an old answer that was sold or hidden since', async () => {
    const casio = await Listing.findOne({ title: 'Casio fx-991ES calculator' });
    await Listing.updateOne({ _id: casio._id }, { $set: { status: 'closed' } });
    try {
      const answer = (await history(alice.agent)).messages[1];
      assert.deepEqual(answer.listings, []);
      assert.equal(answer.gone, 1);
    } finally {
      await Listing.updateOne({ _id: casio._id }, { $set: { status: 'available' } });
    }
  });

  it('older than 7 days: not shown, and MongoDB deletes it by itself (TTL index)', async () => {
    const eightDays = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await AssistantMessage.collection.insertOne({ owner: new mongoose.Types.ObjectId(alice.id), from: 'me', text: 'an old question', createdAt: eightDays });
    assert.ok(!(await history(alice.agent)).messages.some((m) => m.text === 'an old question'));

    const ttl = (await AssistantMessage.collection.indexes()).find((i) => i.expireAfterSeconds !== undefined);
    assert.deepEqual(ttl.key, { createdAt: 1 });
    assert.equal(ttl.expireAfterSeconds, 7 * 24 * 60 * 60);
  });

  it('"Clear chat" deletes only my own chat', async () => {
    const res = await alice.agent.delete('/api/ai/assistant/history');
    assert.equal(res.status, 200);
    assert.deepEqual((await history(alice.agent)).messages, []);
    assert.ok((await history(bob.agent)).messages.length > 0, "Bob's chat is untouched");
  });

  it('is deleted with the account', async () => {
    assert.ok((await AssistantMessage.countDocuments({ owner: bob.id })) > 0);
    await deleteStudentCompletely(bob.id);
    assert.equal(await AssistantMessage.countDocuments({ owner: bob.id }), 0);
  });
});
