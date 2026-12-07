const router = require('express').Router();
const { protect, requireRole } = require('../middleware/auth');
const { supportLimiter } = require('../middleware/rateLimiters');
const { myThread, myUnreadCount, sendAsUser, markReadAsUser } = require('../controllers/supportController');

// Every student can contact support - also one still waiting for verification, or who was rejected
router.use(protect, requireRole('student'));

router.get('/', myThread);
router.get('/unread-count', myUnreadCount);
router.post('/messages', supportLimiter, sendAsUser);
router.post('/read', markReadAsUser);

module.exports = router;
