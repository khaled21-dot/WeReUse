const router = require('express').Router();
const { protect, asMarketplaceUser } = require('../middleware/auth');
const { passwordChangeLimiter } = require('../middleware/rateLimiters');
const { myKeys, createKey, publicKeys, userKey } = require('../controllers/e2eeController');

// Students (also before verification, so their key exists by the time they can chat) and admins (through
// their marketplace account).
router.use(protect, asMarketplaceUser);

router.get('/keys', myKeys);
router.post('/keys', passwordChangeLimiter, createKey);
router.get('/public-keys', publicKeys);
router.get('/users/:id/key', userKey);

module.exports = router;
