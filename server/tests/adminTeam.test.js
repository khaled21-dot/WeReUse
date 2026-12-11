/**
 * The admin team list: every admin can see every other admin (GET /api/admin/admins).
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_admin_team_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_ADMIN_TEAM_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_admin_team_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';

const os = require('os');
const path = require('path');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-admin-team-test-storage-${process.pid}`);

const fs = require('fs');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const Admin = require('../src/models/Admin');
const User = require('../src/models/User');
const AdminActionLog = require('../src/models/AdminActionLog');
const { saveIdCard } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { loginAdmin } = require('./adminLogin');

let first;
let second;
let firstAgent;
let secondAgent;
let student;

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([Admin.init(), User.init(), AdminActionLog.init()]);
  const file = await saveIdCard(createPlaceholderIdCard(), 'png');
  const passwordHash = await Admin.hashPassword('Admin@12345');

  first = await Admin.create({ name: 'First Admin', email: 'first-admin@example.com', phone: '01712345601', passwordHash, universityRegNumber: 'ADMIN-0201', idCardImageUrl: file });
  // the second admin was added by the first one (as the create-admin endpoint logs it)
  second = await Admin.create({ name: 'Second Admin', email: 'second-admin@example.com', phone: '01712345602', passwordHash, universityRegNumber: 'ADMIN-0202', idCardImageUrl: file });
  await AdminActionLog.create({ adminId: first._id, actionType: 'create_admin', targetType: 'admin', targetId: second._id, details: second.email });

  firstAgent = request.agent(app);
  assert.equal((await loginAdmin(firstAgent, 'first-admin@example.com', 'Admin@12345')).status, 200);
  secondAgent = request.agent(app);
  assert.equal((await loginAdmin(secondAgent, 'second-admin@example.com', 'Admin@12345')).status, 200);

  await User.create({ name: 'Plain Student', email: 'plain@example.com', passwordHash: await Admin.hashPassword('Passw0rdOK'), universityRegNumber: '241-35-401', department: 'CSE', batch: '42', idCardImageUrl: file, verificationStatus: 'verified' });
  student = request.agent(app);
  assert.equal((await student.post('/api/auth/login').send({ email: 'plain@example.com', password: 'Passw0rdOK' })).status, 200);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('Admin team list', () => {
  it('every admin sees all admins, oldest first, with who added them', async () => {
    for (const [agent, me] of [[firstAgent, first], [secondAgent, second]]) {
      const res = await agent.get('/api/admin/admins');
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const { admins, total } = res.body.data;
      assert.equal(total, 2);
      assert.deepEqual(admins.map((a) => a.email), ['first-admin@example.com', 'second-admin@example.com']);
      assert.deepEqual(admins.filter((a) => a.isYou).map((a) => a.id), [String(me._id)]);
      assert.equal(admins[0].addedBy, null); // the first admin was set up directly, not by another admin
      assert.deepEqual(admins[1].addedBy, { how: 'created', name: 'First Admin' });
      assert.equal(admins[1].phone, '01712345602');
      assert.equal(admins[1].adminBadge.label, 'Admin');
    }
  });

  it('never shares private details', async () => {
    const res = await firstAgent.get('/api/admin/admins');
    const text = JSON.stringify(res.body);
    for (const secret of ['passwordHash', 'idCardImageUrl', 'universityRegNumber', 'ADMIN-0201', 'regKey', 'loginCode', 'passwordReset', 'emailChange']) {
      assert.ok(!text.includes(secret), `response must not contain ${secret}`);
    }
  });

  it('students and visitors cannot see it', async () => {
    assert.equal((await student.get('/api/admin/admins')).status, 403);
    assert.equal((await request(app).get('/api/admin/admins')).status, 401);
  });
});

describe('Admin messages (admin-to-admin chat)', () => {
  const realtime = require('../src/utils/realtime');
  const pushed = [];
  before(() => realtime.setIo({ to: (room) => ({ emit: (event, payload) => pushed.push({ room, event, payload }) }) }));
  after(() => realtime.setIo(null));

  it('an admin messages another admin; the other sees it, unread, live', async () => {
    const empty = await firstAgent.get(`/api/admin/team-chats/${second._id}`);
    assert.equal(empty.status, 200);
    assert.equal(empty.body.data.chat, null);
    assert.equal(empty.body.data.with.name, 'Second Admin');

    pushed.length = 0;
    const sent = await firstAgent.post(`/api/admin/team-chats/${second._id}/messages`).send({ text: '  Can you check the report box today?  ' });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.equal(sent.body.data.message.text, 'Can you check the report box today?');
    assert.equal(sent.body.data.message.from, String(first._id));

    const toSecond = pushed.filter((p) => p.room === `admin:${second._id}`);
    assert.deepEqual(toSecond.map((p) => p.event), ['adminchat:message', 'adminchat:update']);
    assert.equal(toSecond[0].payload.withId, String(first._id));
    assert.equal(toSecond[1].payload.unread, 1);

    assert.equal((await secondAgent.get('/api/admin/team-chats/unread-count')).body.data.count, 1);
    const list = await secondAgent.get('/api/admin/team-chats');
    assert.equal(list.body.data.chats.length, 1);
    assert.equal(list.body.data.chats[0].with.name, 'First Admin');
    assert.equal(list.body.data.chats[0].unread, 1);
    assert.equal(list.body.data.chats[0].lastMessage.mine, false);
    assert.equal((await firstAgent.get('/api/admin/team-chats')).body.data.chats[0].lastMessage.mine, true);
  });

  it("each admin's photo and name lead to their marketplace profile (/users/:id)", async () => {
    const { profileId } = (await secondAgent.get('/api/admin/team-chats')).body.data.chats[0].with;
    assert.ok(profileId, 'a profile id is sent');
    const staff = await User.findById(profileId).lean();
    assert.equal(String(staff.staffOf), String(first._id), "it is the First Admin's marketplace account");
    assert.equal((await firstAgent.get(`/api/admin/team-chats/${second._id}`)).body.data.with.profileId, String((await User.findOne({ staffOf: second._id }))._id));
    // and the profile page opens
    const profile = await secondAgent.get(`/api/users/${profileId}`);
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
    assert.equal(profile.body.data.profile.isAdmin, true);
  });

  it("an admin's new photo shows on their marketplace profile at once, with the Admin badge", async () => {
    const profileId = String((await User.findOne({ staffOf: first._id }))._id);
    const up = await firstAgent.post('/api/profile/avatar').attach('avatar', createPlaceholderIdCard(), { filename: 'me.png', contentType: 'image/png' });
    assert.equal(up.status, 200, JSON.stringify(up.body));
    const filename = up.body.data.user.avatar;
    assert.ok(filename);
    assert.equal((await User.findById(profileId)).avatar, filename, 'the marketplace copy is updated straight away');
    const profile = (await secondAgent.get(`/api/users/${profileId}`)).body.data.profile;
    assert.equal(profile.avatar, filename);
    assert.equal(profile.adminBadge.label, 'Admin');
    assert.equal(profile.studentId, first.universityRegNumber, "another admin sees the admin's university ID");
    const asStudent = await student.get(`/api/users/${profileId}`);
    assert.equal(asStudent.status, 200);
    assert.equal(asStudent.body.data.profile.studentId, null, "students do not see an admin's university ID");
    assert.equal(asStudent.body.data.profile.universityRegNumber, undefined);
    assert.equal((await secondAgent.get(`/api/profile/avatars/${filename}`)).status, 200); // the photo itself loads

    // even an out-of-date copy (from before this fix) is corrected when the profile is opened
    await User.updateOne({ _id: profileId }, { $set: { avatar: null } });
    assert.equal((await secondAgent.get(`/api/users/${profileId}`)).body.data.profile.avatar, filename);
    assert.equal((await User.findById(profileId)).avatar, filename);

    assert.equal((await firstAgent.delete('/api/profile/avatar')).status, 200);
    assert.equal((await User.findById(profileId)).avatar, null);
    assert.equal((await secondAgent.get(`/api/users/${profileId}`)).body.data.profile.avatar, null);
  });

  it('reading clears the badge and tells the sender ("Seen"); replies go into the same chat', async () => {
    pushed.length = 0;
    assert.equal((await secondAgent.post(`/api/admin/team-chats/${first._id}/read`)).status, 200);
    assert.equal((await secondAgent.get('/api/admin/team-chats/unread-count')).body.data.count, 0);
    assert.ok(pushed.some((p) => p.room === `admin:${first._id}` && p.event === 'adminchat:read' && p.payload.withId === String(second._id)));

    const chat = await firstAgent.get(`/api/admin/team-chats/${second._id}`);
    assert.ok(chat.body.data.chat.theirReadAt);

    assert.equal((await secondAgent.post(`/api/admin/team-chats/${first._id}/messages`).send({ text: 'Done!' })).status, 201);
    const again = await firstAgent.get(`/api/admin/team-chats/${second._id}`);
    assert.deepEqual(again.body.data.messages.map((m) => m.text), ['Can you check the report box today?', 'Done!']);
    assert.equal(again.body.data.chat.unread, 1);
    assert.equal(await AdminChatCount(), 1); // still one chat for the pair
  });

  it('a third admin cannot read the chat; students cannot use admin messages at all', async () => {
    const file = await saveIdCard(createPlaceholderIdCard(), 'png');
    await Admin.create({ name: 'Third Admin', email: 'third-admin@example.com', phone: '01712345603', passwordHash: await Admin.hashPassword('Admin@12345'), universityRegNumber: 'ADMIN-0203', idCardImageUrl: file });
    const third = request.agent(app);
    assert.equal((await loginAdmin(third, 'third-admin@example.com', 'Admin@12345')).status, 200);
    assert.deepEqual((await third.get('/api/admin/team-chats')).body.data.chats, []);
    assert.equal((await third.get(`/api/admin/team-chats/${first._id}`)).body.data.chat, null); // only THEIR chat with first (none)

    assert.equal((await student.get('/api/admin/team-chats')).status, 403);
    assert.equal((await student.post(`/api/admin/team-chats/${first._id}/messages`).send({ text: 'hi' })).status, 403);
  });

  it('rejects messages to yourself, to disabled admins, to unknown ids, and empty ones', async () => {
    assert.equal((await firstAgent.post(`/api/admin/team-chats/${first._id}/messages`).send({ text: 'me' })).status, 400);
    assert.equal((await firstAgent.post(`/api/admin/team-chats/${new mongoose.Types.ObjectId()}/messages`).send({ text: 'x' })).status, 404);
    assert.equal((await firstAgent.post('/api/admin/team-chats/not-an-id/messages').send({ text: 'x' })).status, 404);
    assert.equal((await firstAgent.post(`/api/admin/team-chats/${second._id}/messages`).send({ text: '   ' })).status, 400);

    const file = await saveIdCard(createPlaceholderIdCard(), 'png');
    const gone = await Admin.create({ name: 'Old Admin', email: 'old-admin@example.com', phone: '01712345604', passwordHash: await Admin.hashPassword('Admin@12345'), universityRegNumber: 'ADMIN-0204', idCardImageUrl: file, status: 'disabled' });
    const res = await firstAgent.post(`/api/admin/team-chats/${gone._id}/messages`).send({ text: 'hello?' });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'ADMIN_DISABLED');
  });
});

const AdminChatCount = () => require('../src/models/AdminChat').countDocuments();

describe('Removing an admin', () => {
  it('removes another admin from the whole system: account, sessions, marketplace account, admin chats', async () => {
    const { staffAccountFor } = require('../src/utils/staffAccount');
    const staff = await staffAccountFor(await Admin.findById(second._id));
    assert.ok(staff);
    assert.equal(await AdminChatCount(), 1); // first <-> second, from the tests above

    const res = await firstAgent.delete(`/api/admin/admins/${second._id}`).send({ mode: 'delete', reason: 'Left the team' });
    assert.equal(res.status, 200, JSON.stringify(res.body));

    assert.equal(await Admin.exists({ _id: second._id }), null);
    assert.equal(await User.exists({ _id: staff._id }), null);
    assert.equal(await AdminChatCount(), 0);
    assert.equal(await require('../src/models/AdminChatMessage').countDocuments(), 0);
    assert.equal((await secondAgent.get('/api/admin/admins')).status, 401); // the open session stops working
    assert.equal((await secondAgent.post('/api/auth/login').send({ email: 'second-admin@example.com', password: 'Admin@12345' })).status, 401);

    const log = await AdminActionLog.findOne({ actionType: 'remove_admin', targetId: second._id }).lean();
    assert.equal(String(log.adminId), String(first._id));
    assert.match(log.details, /Second Admin \(second-admin@example\.com\) - Left the team/);
    const list = await firstAgent.get('/api/admin/admins');
    assert.ok(!list.body.data.admins.some((a) => a.email === 'second-admin@example.com'));
  });

  it('by default the admin stays as a regular student: same login, items, chats and wallet', async () => {
    const { staffAccountFor } = require('../src/utils/staffAccount');
    const file = await saveIdCard(createPlaceholderIdCard(), 'png');
    const fourth = await Admin.create({ name: 'Fourth Admin', email: 'fourth-admin@example.com', phone: '01712345605', passwordHash: await Admin.hashPassword('Admin@12345'), universityRegNumber: 'ADMIN-0205', idCardImageUrl: file });
    const fourthAgent = request.agent(app);
    assert.equal((await loginAdmin(fourthAgent, 'fourth-admin@example.com', 'Admin@12345')).status, 200);
    const staff = await staffAccountFor(fourth);
    await User.updateOne({ _id: staff._id }, { $set: { walletBalance: 777 } });
    assert.equal((await fourthAgent.post(`/api/admin/team-chats/${first._id}/messages`).send({ text: 'hi team' })).status, 201);

    const res = await firstAgent.delete(`/api/admin/admins/${fourth._id}`).send({ reason: 'Back to studies' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.mode, 'student');
    assert.match(res.body.message, /stay as a student/);

    assert.equal(await Admin.exists({ _id: fourth._id }), null);
    const student = await User.findById(staff._id).lean(); // their marketplace account IS their student account now
    assert.equal(student.email, 'fourth-admin@example.com');
    assert.equal(student.universityRegNumber, 'ADMIN-0205');
    assert.equal(student.staffOf, null);
    assert.equal(student.verificationStatus, 'verified');
    assert.equal(student.walletBalance, 777);
    assert.equal(student.idCardImageUrl, file);
    assert.equal(await AdminChatCount(), 0); // admin-only chats go with the role

    assert.equal((await fourthAgent.get('/api/admin/admins')).status, 401); // the admin session ended
    const again = request.agent(app);
    const login = await again.post('/api/auth/login').send({ email: 'fourth-admin@example.com', password: 'Admin@12345' });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    assert.equal(login.body.data.user.role, 'student');
    assert.equal(login.body.data.user.id, String(staff._id));
    assert.equal((await again.get('/api/admin/admins')).status, 403);

    const log = await AdminActionLog.findOne({ actionType: 'demote_admin', targetId: fourth._id }).lean();
    assert.match(log.details, /Fourth Admin \(fourth-admin@example\.com\) - Back to studies/);
  });

  it('an admin who never used the marketplace gets a new student account with the same login', async () => {
    const file = await saveIdCard(createPlaceholderIdCard(), 'png');
    const fifth = await Admin.create({ name: 'Fifth Admin', email: 'fifth-admin@example.com', phone: '01712345606', passwordHash: await Admin.hashPassword('Admin@12345'), universityRegNumber: 'ADMIN-0206', idCardImageUrl: file });
    assert.equal(await User.exists({ staffOf: fifth._id }), null);
    assert.equal((await firstAgent.delete(`/api/admin/admins/${fifth._id}`).send({ mode: 'student' })).status, 200);
    const student = await User.findOne({ email: 'fifth-admin@example.com' }).lean();
    assert.equal(String(student._id), String(fifth._id));
    assert.equal((await request(app).post('/api/auth/login').send({ email: 'fifth-admin@example.com', password: 'Admin@12345' })).status, 200);
  });

  it('refuses an unknown mode', async () => {
    const third = await Admin.findOne({ email: 'third-admin@example.com' });
    const res = await firstAgent.delete(`/api/admin/admins/${third._id}`).send({ mode: 'fire' });
    assert.equal(res.status, 400);
    assert.ok(await Admin.exists({ _id: third._id }));
  });

  it('cannot remove yourself, an unknown admin, or be used by students', async () => {
    const self = await firstAgent.delete(`/api/admin/admins/${first._id}`);
    assert.equal(self.status, 409);
    assert.equal(self.body.code, 'SELF');
    assert.equal((await firstAgent.delete(`/api/admin/admins/${new mongoose.Types.ObjectId()}`)).status, 404);
    assert.equal((await firstAgent.delete('/api/admin/admins/nope')).status, 404);
    assert.equal((await student.delete(`/api/admin/admins/${first._id}`)).status, 403);
    assert.ok(await Admin.exists({ _id: first._id }));
  });

  it('never removes the last active admin', async () => {
    const { removeAdminCompletely } = require('../src/utils/accountCleanup');
    const others = await Admin.find({ _id: { $ne: first._id }, status: 'active' });
    for (const a of others) assert.ok(await removeAdminCompletely(a));
    await assert.rejects(removeAdminCompletely(first._id), (err) => err.appCode === 'LAST_ADMIN');
    assert.ok(await Admin.exists({ _id: first._id }));
  });
});
