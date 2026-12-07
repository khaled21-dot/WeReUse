const router = require('express').Router();
const { protect, requireVerified, asMarketplaceUser } = require('../middleware/auth');
const { messageLimiter, startChatLimiter } = require('../middleware/rateLimiters');
const {
  startConversation,
  listConversations,
  unreadCount,
  getConversation,
  listMessages,
  sendMessage,
  respondToOffer,
  markRead,
} = require('../controllers/chatController');

// Chat: verified students, and admins through their marketplace account.
router.use(protect, asMarketplaceUser, requireVerified);

router.get('/', listConversations);
router.get('/unread-count', unreadCount); // must come before "/:id"
router.post('/', startChatLimiter, startConversation);

router.get('/:id', getConversation);
router.get('/:id/messages', listMessages);
router.post('/:id/messages', messageLimiter, sendMessage);
router.patch('/:id/messages/:messageId/offer', respondToOffer);
router.post('/:id/read', markRead);

module.exports = router;