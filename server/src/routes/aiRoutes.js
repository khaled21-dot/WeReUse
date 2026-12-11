const router = require('express').Router();
const { protect, requireRole, requireVerified, withMarketplaceId } = require('../middleware/auth');
const { aiLimiter } = require('../middleware/rateLimiters');
const { estimate, checkListing, modelStatus, retrain, ask, history, clearHistory } = require('../controllers/aiController');

router.use(protect);

// Buyers checking an item's price: any logged-in user who can see the item
router.get('/listings/:id/price-check', aiLimiter, checkListing);
// The assistant chat (floating button): find items from a description, answer questions. Any logged-in user,
// like browsing; answers show only what the browse page would show them.
router.post('/assistant', aiLimiter, withMarketplaceId, ask);
// Its saved chat (the last 7 days - older messages are deleted automatically), and "Clear chat". Always the
// logged-in account's own chat: there is no id in these addresses.
router.get('/assistant/history', withMarketplaceId, history);
router.delete('/assistant/history', clearHistory);
// Free-form estimate (e.g. a seller pricing a new item): verified students and admins
router.post('/price-estimate', requireVerified, aiLimiter, estimate);

// Admin: how good the model is, and retraining it now
router.get('/model', requireRole('admin'), modelStatus);
router.post('/model/retrain', requireRole('admin'), retrain);

module.exports = router;
