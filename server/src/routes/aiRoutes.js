const router = require('express').Router();
const { protect, requireRole, requireVerified } = require('../middleware/auth');
const { aiLimiter } = require('../middleware/rateLimiters');
const { estimate, checkListing, modelStatus, retrain } = require('../controllers/aiController');

router.use(protect);

// Buyers checking an item's price: any logged-in user who can see the item
router.get('/listings/:id/price-check', aiLimiter, checkListing);
// Free-form estimate (e.g. a seller pricing a new item): verified students and admins
router.post('/price-estimate', requireVerified, aiLimiter, estimate);

// Admin: how good the model is, and retraining it now
router.get('/model', requireRole('admin'), modelStatus);
router.post('/model/retrain', requireRole('admin'), retrain);

module.exports = router;
