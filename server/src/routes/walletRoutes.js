const router = require('express').Router();
const { protect, requireVerified, asMarketplaceUser } = require('../middleware/auth');
const { getWallet } = require('../controllers/orderController');

router.get('/', protect, asMarketplaceUser, requireVerified, getWallet);

module.exports = router;
