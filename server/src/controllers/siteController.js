/**
 * The public "About" and "Contact" pages.
 *
 *   GET /api/site          anyone (no login needed)   { about, vision, contact, updatedAt }
 *   PUT /api/admin/site    admins only                { about, vision?, contact: { email, phone, address, hours, note, facebook, twitter } }
 */
const SiteInfo = require('../models/SiteInfo');
const AdminActionLog = require('../models/AdminActionLog');
const asyncHandler = require('../utils/asyncHandler');
const { parse, siteInfoSchema } = require('../utils/validators');

// shown until an admin writes their own text
const DEFAULT_ABOUT = [
  'WeReUse is the campus marketplace for Daffodil International University students.',
  'Students sell, swap and donate things they no longer need - books, electronics, lab equipment and more - to other students on campus. Every account is checked against a university ID card, so you always deal with real DIU students.',
  'Agree on a price in the chat, meet at a pickup point on campus, and rate each other after the deal.',
].join('\n\n');

// "Our vision", shown until an admin writes their own (an admin can also clear it to hide the box)
const DEFAULT_VISION = [
  'A campus where nothing useful goes to waste.',
  'We want every book, gadget and piece of lab equipment at DIU to get a second life with another student - saving money for students, cutting waste, and building a community that shares instead of throwing away.',
].join('\n\n');

const EMPTY_CONTACT = { email: '', phone: '', address: '', hours: '', note: '', facebook: '', twitter: '' };

function present(doc) {
  const info = doc ? doc.toJSON() : {};
  return {
    about: info.about || DEFAULT_ABOUT,
    vision: info.vision == null ? DEFAULT_VISION : info.vision,
    contact: { ...EMPTY_CONTACT, ...(info.contact || {}) },
    updatedAt: info.updatedAt || null,
  };
}

/** GET /api/site */
exports.getSiteInfo = asyncHandler(async (req, res) => {
  const doc = await SiteInfo.findOne({ key: 'site' });
  res.set('Cache-Control', 'no-cache');
  res.json({ success: true, data: present(doc) });
});

/** PUT /api/admin/site */
exports.updateSiteInfo = asyncHandler(async (req, res) => {
  const body = parse(siteInfoSchema, req.body);
  const doc = await SiteInfo.findOneAndUpdate(
    { key: 'site' },
    { $set: { about: body.about, contact: body.contact, ...(body.vision !== undefined ? { vision: body.vision } : {}), updatedBy: req.user._id } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  await AdminActionLog.create({
    adminId: req.user._id,
    actionType: 'update_site_info',
    targetType: 'site',
    targetId: doc._id,
    details: 'Updated the About and Contact pages.',
  }).catch((err) => console.error('Could not log the site update:', err.message));
  res.json({ success: true, message: 'The About and Contact pages were saved.', data: present(doc) });
});

exports.DEFAULT_ABOUT = DEFAULT_ABOUT;
exports.DEFAULT_VISION = DEFAULT_VISION;
