const router = require('express').Router();
const { protect, requireVerified, asMarketplaceUser } = require('../middleware/auth');
const { orderLimiter } = require('../middleware/rateLimiters');
const { checkout, createOrder, listOrders, rateOrder } = require('../controllers/orderController');

// Demo payments: verified students, and admins through their marketplace account.
router.use(protect, asMarketplaceUser, requireVerified);

router.get('/', listOrders); //                 ?role=buying|selling
router.get('/checkout', checkout); //           ?listingId=&conversationId=   (before "/:id" routes)
router.post('/', orderLimiter, createOrder);
router.post('/:id/rating', rateOrder);

module.exports = router;
