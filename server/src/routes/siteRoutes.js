const router = require('express').Router();
const { getSiteInfo } = require('../controllers/siteController');

// The About and Contact pages: public, no login needed (admins edit them under /api/admin/site)
router.get('/', getSiteInfo);

module.exports = router;
