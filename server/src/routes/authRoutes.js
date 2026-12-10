const router = require('express').Router();
const { register, verifyEmail, resendCode, login, verifyAdminLoginCode, resendAdminLoginCode, logout, me, forgotPassword, resetPassword } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { uploadIdCard } = require('../middleware/upload');
const sanitize = require('../middleware/sanitize');
const { loginLimiter, registerLimiter, codeRequestLimiter, codeVerifyLimiter } = require('../middleware/rateLimiters');

router.post('/register', registerLimiter, codeRequestLimiter, uploadIdCard, sanitize, register); // step 1
router.post('/verify-email', codeVerifyLimiter, verifyEmail); // step 2
router.post('/resend-code', codeRequestLimiter, resendCode);
router.post('/login', loginLimiter, login);
router.post('/login/verify-code', codeVerifyLimiter, verifyAdminLoginCode); // admins: step 2 (the e-mailed code)
router.post('/login/resend-code', codeRequestLimiter, resendAdminLoginCode);
router.post('/logout', logout);
router.post('/forgot-password', codeRequestLimiter, forgotPassword);
router.post('/reset-password', codeVerifyLimiter, resetPassword);
router.get('/me', protect, me);

module.exports = router;