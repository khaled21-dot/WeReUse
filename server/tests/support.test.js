/**
 * Support chat between students and the admin team.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_support_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'false';
process.env.MONGODB_URI = process.env.MONGODB_SUPPORT_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_support_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-support-test-storage-${process.pid}`);

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const Admin = require('../src/models/Admin');
const Notification = require('../src/models/Notification');
const SupportThread = require('../src/models/SupportThread');
const SupportMessage = require('../src/models/SupportMessage');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { loginAdmin } = require('./adminLogin');

let admin;
let admin2;
let student;
let other;

async function loginAs(email, password) {
  const agent = request.agent(app);
  const res = await loginAdmin(agent, email, password); // also fine for students (one step)
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return agent;
}

async function makeAdmin(n) {
  const file = await saveIdCard(createPlaceholderIdCard(), 'png');
  await Admin.create({
    name: `Support Admin ${n}`,
    email: `admin${n}@example.com`,
    phone: `0171234567${n}`,
    passwordHash: await Admin.hashPassword('Admin@12345'),
    universityRegNumber: `ADMIN-000${n}`,
    idCardImageUrl: file,
  });
  return { agent: await loginAs(`admin${n}@example.com`, 'Admin@12345') };
}

async function makeStudent(key, n, status = 'verified') {
  const user = await User.create({
    name: `Student ${key}`,
    email: `${key}@example.com`,
    passwordHash: await User.hashPassword('Passw0rdOK'),
    universityRegNumber: `241-35-${String(n).padStart(3, '0')}`,
    verificationStatus: status,
    avatar: `${'a'.repeat(8)}-bbbb-4ccc-8ddd-${String(n).padStart(12, '0')}.jpg`,
  });
  return { agent: await loginAs(`${key}@example.com`, 'Passw0rdOK'), id: String(user._id), avatar: user.avatar };
}

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), Admin.init(), SupportThread.init(), SupportMessage.init()]);
  admin = await makeAdmin(1);
  admin2 = await makeAdmin(2);
  student = await makeStudent('rahim', 1);
  other = await makeStudent('pending', 2, 'pending');
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('support chat', () => {
  let threadId;

  it('a student starts a conversation by writing; admins see it as unread', async () => {
    let res = await student.agent.get('/api/support');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.thread, null);

    res = await student.agent.post('/api/support/messages').send({ text: 'My payment did not go through. Can you check?' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    threadId = res.body.data.thread.id;
    assert.equal(res.body.data.message.from, 'user');

    const list = await admin.agent.get('/api/admin/support');
    assert.equal(list.status, 200);
    assert.equal(list.body.data.counts.open, 1);
    assert.equal(list.body.data.counts.unread, 1);
    const row = list.body.data.threads[0];
    assert.equal(row.user.name, 'Student rahim');
    assert.equal(row.user.avatar, student.avatar); // the student's own saved photo
    assert.equal(row.unread, 1);
    assert.match(row.lastMessage.text, /payment did not go through/);
    assert.equal((await admin.agent.get('/api/admin/support/unread-count')).body.data.count, 1);
  });

  it('any admin replies as "WeReUse Support"; the student is notified and does not see which admin', async () => {
    const res = await admin2.agent.post(`/api/admin/support/${threadId}/messages`).send({ text: 'Hi Rahim, we are looking into it now.' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.message.adminName, 'Support Admin 2'); // admins see who answered

    const mine = await student.agent.get('/api/support');
    assert.equal(mine.body.data.messages.length, 2);
    const reply = mine.body.data.messages[1];
    assert.equal(reply.from, 'admin');
    assert.equal(reply.adminName, undefined, 'students only see "WeReUse Support"');
    assert.equal(mine.body.data.thread.unread, 1);
    assert.equal((await student.agent.get('/api/support/unread-count')).body.data.count, 1);

    const note = await Notification.findOne({ userId: student.id, type: 'support' }).lean();
    assert.match(note.message, /WeReUse Support replied: Hi Rahim/);

    // replying counts as reading for the admin team
    assert.equal((await admin.agent.get('/api/admin/support/unread-count')).body.data.count, 0);

    await student.agent.post('/api/support/read');
    assert.equal((await student.agent.get('/api/support/unread-count')).body.data.count, 0);
    assert.equal((await Notification.findOne({ userId: student.id, type: 'support' }).lean()).isRead, true);
  });

  it('admins open a conversation with its history, and can close and reopen it; a new student message reopens it', async () => {
    const view = await admin.agent.get(`/api/admin/support/${threadId}`);
    assert.equal(view.status, 200);
    assert.deepEqual(view.body.data.messages.map((m) => m.from), ['user', 'admin']);

    let res = await admin.agent.patch(`/api/admin/support/${threadId}`).send({ status: 'closed' });
    assert.equal(res.status, 200);
    assert.equal((await admin.agent.get('/api/admin/support?status=closed')).body.data.threads.length, 1);
    assert.equal((await admin.agent.get('/api/admin/support')).body.data.threads.length, 0);

    res = await student.agent.post('/api/support/messages').send({ text: 'Thanks! It works now.' });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.thread.status, 'open');
    assert.equal(await SupportThread.countDocuments({ user: student.id }), 1, 'still one conversation per student');
  });

  it('is private: students only reach their own conversation, never the admin endpoints', async () => {
    assert.equal((await other.agent.get('/api/support')).body.data.thread, null); // a pending student can write too
    assert.equal((await other.agent.post('/api/support/messages').send({ text: 'When will my ID be checked?' })).status, 201);
    assert.equal((await student.agent.get(`/api/admin/support/${threadId}`)).status, 403);
    assert.equal((await student.agent.get('/api/admin/support')).status, 403);
    assert.equal((await admin.agent.get('/api/support')).status, 403); // admins use the admin side
    assert.equal((await request(app).get('/api/support')).status, 401);
  });

  it('checks the message text', async () => {
    assert.equal((await student.agent.post('/api/support/messages').send({ text: '   ' })).status, 400);
    assert.equal((await student.agent.post('/api/support/messages').send({ text: 'x'.repeat(2001) })).status, 400);
    assert.equal((await admin.agent.post(`/api/admin/support/${threadId}/messages`).send({ text: '' })).status, 400);
    assert.equal((await admin.agent.get('/api/admin/support/not-an-id')).status, 404);
  });

  it('searches conversations by student name or email', async () => {
    const res = await admin.agent.get('/api/admin/support?status=all&search=pending@');
    assert.equal(res.body.data.threads.length, 1);
    assert.equal(res.body.data.threads[0].user.name, 'Student pending');
  });

  it('deleting a student removes their support conversation', async () => {
    assert.equal((await admin.agent.delete(`/api/admin/users/${other.id}`)).status, 200);
    assert.equal(await SupportThread.countDocuments({ user: other.id }), 0);
  });
});
