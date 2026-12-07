const router = require('express').Router();
const supportAdmin = require('../controllers/supportController');
const {
  getStats,
  listVerifications,
  approve,
  reject,
  createAdmin,
  promoteStudent,
  getAdminIdCard,
  deleteUser,
} = require('../controllers/adminController');
const {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} = require('../controllers/categoryController');
const {
  adminListComplaints,
  adminUpdateComplaint,
  adminListWallets,
  adminWalletTransactions,
  adminAdjustWallet,
} = require('../controllers/complaintController');
const { adminListReports, adminUpdateReport, adminModerateUser } = require('../controllers/userController');
const { updateSiteInfo } = require('../controllers/siteController');
const { protect, requireRole } = require('../middleware/auth');
const { uploadIdCard } = require('../middleware/upload');
const sanitize = require('../middleware/sanitize');

router.use(protect, requireRole('admin'));

router.put('/site', sanitize, updateSiteInfo); // the About and Contact pages
router.get('/stats', getStats);
router.get('/verifications', listVerifications);
router.patch('/verifications/:id/approve', approve);
router.patch('/verifications/:id/reject', reject);

router.post('/students/:id/promote', promoteStudent); // any admin may make any (active) student an admin
router.post('/admins', uploadIdCard, sanitize, createAdmin); // upload runs only AFTER the admin check
router.get('/id-card/:adminId', getAdminIdCard);

// Category management (CRUD)
router.get('/categories', listCategories);
router.post('/categories', createCategory);
router.patch('/categories/:id', updateCategory);
router.delete('/categories/:id', deleteCategory);

// Demo wallets: see balances, add or remove demo money
router.get('/wallets', adminListWallets);
router.get('/wallets/:id/transactions', adminWalletTransactions);
router.post('/wallets/:id/adjust', adminAdjustWallet);

// Complaint box
router.get('/complaints', adminListComplaints);
router.patch('/complaints/:id', adminUpdateComplaint);

// Report box (students reporting students) and blocking / removing accounts
router.get('/reports', adminListReports);
router.patch('/reports/:id', adminUpdateReport);
router.post('/users/:id/moderate', adminModerateUser); // block for N days / remove (ban) / unblock
router.delete('/users/:id', deleteUser); //                 delete the account completely

// support chat with students (any admin can answer)
router.get('/support', supportAdmin.adminList);
router.get('/support/unread-count', supportAdmin.adminUnreadCount); // before "/support/:id"
router.get('/support/:id', supportAdmin.adminGet);
router.post('/support/:id/messages', supportAdmin.adminReply);
router.post('/support/:id/read', supportAdmin.adminMarkRead);
router.patch('/support/:id', supportAdmin.adminSetStatus);

module.exports = router;