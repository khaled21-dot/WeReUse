/**
 * WeReUse AI Assistant's ID check decisions and the barcode, re-registering after a rejection, admins deleting /
 * blocking students, and images found whichever storage they were saved in.
 * Run with:  npm test      (MongoDB must be running; uses its own "wereuse_verification_test" database)
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_VERIFICATION_TEST_URI || 'mongodb://127.0.0.1:27017/wereuse_verification_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';
process.env.AUTO_VERIFY = 'true';
process.env.AUTO_VERIFY_MAX_ATTEMPTS = '5';

const os = require('os');
const path = require('path');
process.env.STORAGE_DIR = path.join(os.tmpdir(), `wereuse-verification-test-storage-${process.pid}`);

const fs = require('fs');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../src/app');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const Admin = require('../src/models/Admin');
const Listing = require('../src/models/Listing');
const AdminActionLog = require('../src/models/AdminActionLog');
const { saveIdCard, readStoredFile, ID_DIR } = require('../src/utils/fileStore');
const { createPlaceholderIdCard } = require('../src/utils/placeholderIdCard');
const { lastCodeFor } = require('../src/utils/mailer');
const { setReader, setBarcodeReader } = require('../src/utils/autoVerify/idReader');
const { combine } = require('../src/utils/autoVerify/reuseAiIdCheck');
const { whenIdle, resumePending } = require('../src/utils/autoVerify/service');
const { loginAdmin } = require('./adminLogin');
const { jpg } = require('./images'); // small REAL photos: uploads are decoded and re-saved

const cardFor = (name, reg) => ({ text: `DAFFODIL INTERNATIONAL UNIVERSITY\nName: ${name.toUpperCase()}\nID: ${reg}\nDepartment: CSE`, confidence: 85 });
// fakes: what the OCR "reads" and what the barcode reader "sees"
let seen = () => ({ text: '', confidence: 0 });
setReader(async () => seen());
let barcode = null; // null = no barcode read
setBarcodeReader(async () => (barcode ? { text: barcode, format: 'Code128' } : null));

let admin;
let counter = 0;

/** Signs a student up; `card(name, reg)` is what WeReUse AI Assistant will read on their ID card */
async function signUp(name = 'Nusrat Jahan Mim', regOverride, card = cardFor) {
  counter += 1;
  const agent = request.agent(app);
  const email = `student${counter}@example.com`;
  const reg = regOverride || `241-35-${String(200 + counter)}`;
  seen = () => card(name, reg);
  const form = agent.post('/api/auth/register');
  const fields = { name, email, password: 'Passw0rdOK', confirmPassword: 'Passw0rdOK', universityRegNumber: reg, department: 'CSE', batch: '42' };
  for (const [k, v] of Object.entries(fields)) form.field(k, v);
  form.attach('idCard', jpg(), { filename: 'id.jpg', contentType: 'image/jpeg' });
  const sent = await form;
  assert.equal(sent.status, 202, JSON.stringify(sent.body));
  const res = await agent.post('/api/auth/verify-email').send({ email, code: lastCodeFor(email) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { agent, email, reg, name, id: res.body.data.user.id };
}

const me = async (s) => (await s.agent.get('/api/auth/me')).body.data.user;

before(async () => {
  await connectDB();
  assert.ok(mongoose.connection.name.endsWith('_test'), 'Refusing to run tests on a non-test database');
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), Admin.init(), AdminActionLog.init()]);
  const file = await saveIdCard(createPlaceholderIdCard(), 'png');
  await Admin.create({
    name: 'Test Admin',
    email: 'admin@example.com',
    phone: '01712345678',
    passwordHash: await Admin.hashPassword('Admin@12345'),
    universityRegNumber: 'ADMIN-0001',
    idCardImageUrl: file,
  });
  const agent = request.agent(app);
  assert.equal((await loginAdmin(agent, 'admin@example.com', 'Admin@12345')).status, 200);
  admin = { agent };
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(process.env.STORAGE_DIR, { recursive: true, force: true });
});

describe('WeReUse AI Assistant ID check (card only)', () => {
  it('approves a matching card straight away - no camera step, no admin needed', async () => {
    const s = await signUp();
    await whenIdle();
    const user = await me(s);
    assert.equal(user.verificationStatus, 'verified');
    assert.equal(user.autoVerification.decision, 'approved');
    assert.match(user.autoVerification.summary, /WeReUse AI Assistant approved the ID \(\d+% confident\) - card: registration number exact/);
    assert.doesNotMatch(user.autoVerification.summary, /face/);
    assert.ok(user.aiConfidence >= 90);
    assert.equal(user.faceVerification, undefined, 'no face check data is sent to the student');
  });

  it('the face check routes are gone', async () => {
    const s = await signUp();
    await whenIdle();
    assert.equal((await s.agent.post('/api/verification/face')).status, 404);
    assert.equal((await s.agent.get('/api/verification/face/handoff/not-a-real-token-at-all-1234')).status, 404);
  });

  it('a student left waiting for the old face check is checked on the next start', async () => {
    const s = await signUp('Waiting Face Student', undefined, () => ({ text: '', confidence: 0 }));
    await whenIdle();
    // as the old version left them: waiting for a camera step that no longer exists
    await User.updateOne({ _id: s.id }, { $set: { verificationStatus: 'pending', 'autoVerification.state': 'awaiting_face', 'autoVerification.decision': null } });
    seen = () => cardFor(s.name, s.reg);
    const queued = await resumePending();
    assert.ok(queued >= 1);
    await whenIdle();
    assert.equal((await me(s)).verificationStatus, 'verified');
  });

  it('decides from the card text (pure rules)', () => {
    const text = (regNumber, nameScore, decision = 'review', code = 'reg_not_found') => ({ decision, code, reason: decision === 'rejected' ? 'Not your card.' : '', checks: { readable: true, regNumber, nameScore } });
    const approved = combine({ text: text('exact', 1, 'approved', 'ok') });
    assert.equal(approved.decision, 'approved');
    assert.equal(approved.code, 'ok');
    assert.equal(approved.confidence, 100);
    assert.equal(combine({ text: text('none', 1) }).decision, 'review');
    const rejected = combine({ text: text('none', 0.1, 'rejected', 'reg_and_name_missing') });
    assert.equal(rejected.decision, 'rejected');
    assert.equal(rejected.reason, 'Not your card.');
    // a barcode that disagrees with the printed ID lowers the confidence
    const odd = combine({ text: { ...text('exact', 1, 'review', 'barcode_mismatch'), checks: { regNumber: 'exact', nameScore: 1, barcode: 'mismatch' } } });
    assert.equal(odd.decision, 'review');
    assert.ok(odd.confidence < approved.confidence);
    // the summary for admins never mentions the university name (it is not checked)
    assert.doesNotMatch(approved.summary, /universit/i);
  });
});

describe('the barcode in the WeReUse AI Assistant check', () => {
  it('a barcode that matches the ID printed on the card supports the approval; the admin summary says so', async () => {
    barcode = '241-35-901';
    const s = await signUp('Barcode Match Student', '241-35-901');
    await whenIdle();
    const user = await me(s);
    assert.equal(user.verificationStatus, 'verified');
    assert.equal(user.autoVerification.checks.barcode, 'match');
    assert.match(user.autoVerification.summary, /barcode matches the printed ID/);
  });

  it('a card whose printed ID disagrees with its barcode goes to an admin', async () => {
    barcode = '241-35-999';
    const s = await signUp('Barcode Other Student', '241-35-902');
    await whenIdle();
    const user = await me(s);
    assert.equal(user.verificationStatus, 'pending');
    assert.equal(user.autoVerification.decision, 'review');
    assert.equal(user.autoVerification.checks.barcode, 'mismatch');
    assert.match(user.autoVerification.summary, /barcode does NOT match the printed ID/);
    barcode = null;
  });
});

describe('a rejected sign-up does not block the email or registration number', () => {
  it('registering again replaces the rejected account', async () => {
    // the card belongs to somebody else: WeReUse AI Assistant rejects it
    const s = await signUp('Tanvir Hasan', '241-35-777', () => cardFor('Somebody Else Entirely', '999-99-999'));
    await whenIdle();
    assert.equal((await me(s)).verificationStatus, 'rejected');
    seen = () => cardFor('Tanvir Hasan', '241-35-777');

    // the same person signs up again with the same email and number
    const agent = request.agent(app);
    const form = agent.post('/api/auth/register');
    const fields = { name: 'Tanvir Hasan', email: s.email, password: 'Passw0rdOK', confirmPassword: 'Passw0rdOK', universityRegNumber: '24135777', department: 'CSE', batch: '42' };
    for (const [k, v] of Object.entries(fields)) form.field(k, v);
    form.attach('idCard', jpg(), { filename: 'id.jpg', contentType: 'image/jpeg' });
    const res = await form;
    assert.equal(res.status, 202, JSON.stringify(res.body));
    assert.equal(await User.exists({ _id: s.id }), null, 'the rejected account is gone');
    const created = await agent.post('/api/auth/verify-email').send({ email: s.email, code: lastCodeFor(s.email) });
    assert.equal(created.status, 201);
  });

  it('a VERIFIED or PENDING account still blocks its email and number', async () => {
    const s = await signUp('Farhana Akter', '241-35-888');
    const form = request(app).post('/api/auth/register');
    const fields = { name: 'Someone', email: `other-${s.email}`, password: 'Passw0rdOK', confirmPassword: 'Passw0rdOK', universityRegNumber: s.reg, department: 'CSE', batch: '42' };
    for (const [k, v] of Object.entries(fields)) form.field(k, v);
    form.attach('idCard', jpg(), { filename: 'id.jpg', contentType: 'image/jpeg' });
    const res = await form;
    assert.equal(res.status, 409);
    assert.ok(res.body.errors.universityRegNumber);
  });
});

describe('admins manage students', () => {
  it('deletes a student completely; the email and number can be used again', async () => {
    const s = await signUp('Delete Me Please', '241-35-999');
    await User.updateOne({ _id: s.id }, { $set: { verificationStatus: 'verified' } });
    const cats = await admin.agent.post('/api/admin/categories').send({ name: 'Books', isActive: true });
    let req = s.agent.post('/api/listings');
    for (const [k, v] of Object.entries({ title: 'Old book', description: 'A book in good shape, read once.', category: cats.body.data.category.id, listingType: 'donate', condition: 'new' })) req = req.field(k, v);
    assert.equal((await req.attach('images', jpg(), { filename: 'p.jpg', contentType: 'image/jpeg' })).status, 201);

    assert.equal((await s.agent.delete(`/api/admin/users/${s.id}`)).status, 403); // students cannot
    const res = await admin.agent.delete(`/api/admin/users/${s.id}`).send({ reason: 'Asked to leave' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(await User.exists({ _id: s.id }), null);
    assert.equal(await Listing.countDocuments({ seller: s.id }), 0);
    assert.equal((await s.agent.get('/api/auth/me')).status, 401);
    const log = await AdminActionLog.findOne({ actionType: 'delete_user', targetId: s.id }).lean();
    assert.match(log.details, /Asked to leave/);
    assert.equal((await admin.agent.delete(`/api/admin/users/${s.id}`)).status, 404);
  });

  it('blocks and unblocks a student from the user list', async () => {
    const s = await signUp('Block Me Briefly', '241-35-555');
    let res = await admin.agent.post(`/api/admin/users/${s.id}/moderate`).send({ action: 'suspend', days: 3, reason: 'Spamming the chat' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await s.agent.get('/api/auth/me')).status, 403);
    res = await admin.agent.post(`/api/admin/users/${s.id}/moderate`).send({ action: 'restore' });
    assert.equal(res.status, 200);
    assert.equal((await s.agent.get('/api/auth/me')).status, 200);
  });
});

describe('uploaded images are found wherever they were saved', () => {
  it('reads a file that only exists in the other storage (disk vs database)', async () => {
    // this server stores on disk; put a file ONLY in the database, as the hosted copy would
    const name = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg';
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });
    await new Promise((resolve, reject) => bucket.openUploadStream(`id-cards/${name}`).on('error', reject).on('finish', resolve).end(jpg(42)));
    assert.equal(fs.existsSync(path.join(ID_DIR, name)), false);
    const found = await readStoredFile('id-cards', name);
    assert.ok(found && found.equals(jpg(42)));
  });
});
