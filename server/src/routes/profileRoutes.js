const router = require('express').Router();
const {
  updateProfile,
  changePassword,
  requestEmailChange,
  confirmEmailChange,
  resendEmailChange,
  cancelEmailChange,
  uploadAvatar,
  removeAvatar,
  sendAvatar,
} = require('../controllers/profileController');
const { protect, requireVerified, asMarketplaceUser } = require('../middleware/auth');
const { listPickupLocations, addPickupLocation, removePickupLocation } = require('../controllers/orderController');
const { uploadAvatar: readAvatarFile } = require('../middleware/upload');
const { codeRequestLimiter, codeVerifyLimiter, passwordChangeLimiter } = require('../middleware/rateLimiters');

// Profile photo: every logged-in account (also students still waiting for verification)
router.get('/avatars/:filename', protect, sendAvatar);
router.post('/avatar', protect, readAvatarFile, uploadAvatar);
router.delete('/avatar', protect, removeAvatar);
// Changing the password: every account (a pending student may have to replace a weak password, too)
router.post('/password', protect, passwordChangeLimiter, changePassword);

// Everything else: only verified students and admins may edit a profile (requireVerified lets admins through)
router.use(protect, requireVerified);

router.patch('/', updateProfile);
router.post('/email/request', passwordChangeLimiter, codeRequestLimiter, requestEmailChange);
router.post('/email/confirm', codeVerifyLimiter, confirmEmailChange);
router.post('/email/resend', codeRequestLimiter, resendEmailChange);
router.delete('/email', cancelEmailChange);

// Where buyers can collect this student's items (chosen by the buyer when paying)
router.get('/pickup-locations', asMarketplaceUser, listPickupLocations);
router.post('/pickup-locations', asMarketplaceUser, addPickupLocation);
router.delete('/pickup-locations/:locationId', asMarketplaceUser, removePickupLocation);

module.exports = router;
