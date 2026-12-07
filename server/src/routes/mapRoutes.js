const router = require('express').Router();
const { protect, requireVerified } = require('../middleware/auth');
const { geocodeLimiter } = require('../middleware/rateLimiters');
const { pickupSpots, geocode, reverse } = require('../controllers/mapController');

// Verified students and admins: exact meeting places are not shown to accounts whose ID is not checked yet
router.use(protect, requireVerified);

router.get('/pickup-spots', pickupSpots);
router.get('/geocode', geocodeLimiter, geocode);
router.get('/reverse', geocodeLimiter, reverse);

module.exports = router;
