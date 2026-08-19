import { Router } from 'express';
import {
  checkUsername,
  getUserProfile,
  updateProfile,
  updatePrivacySettings,
  changePassword,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
  deactivateAccount,
  deleteAccount,
  getUserPointsHistory,
  unlockModelTest,
  updatePushToken,
} from '../controllers/user.controller.js';
import { authenticateToken, optionalAuth } from '../middlewares/auth.middleware.js';

const router = Router();

// Public User Routes
router.get('/check-username', checkUsername);
router.get('/points/history', authenticateToken, getUserPointsHistory);
router.post('/unlock-exam', authenticateToken, unlockModelTest);
router.get('/:idOrUsername', optionalAuth, getUserProfile);
router.get('/:idOrUsername/followers', optionalAuth, getFollowers);
router.get('/:idOrUsername/following', optionalAuth, getFollowing);

// Protected User Routes (Require JWT Auth)
router.patch('/profile', authenticateToken, updateProfile);
router.patch('/privacy', authenticateToken, updatePrivacySettings);
router.patch('/push-token', authenticateToken, updatePushToken);
router.put('/change-password', authenticateToken, changePassword);
router.post('/:idOrUsername/follow', authenticateToken, followUser);
router.post('/:idOrUsername/unfollow', authenticateToken, unfollowUser);
router.patch('/deactivate', authenticateToken, deactivateAccount);
router.delete('/account', authenticateToken, deleteAccount);

export default router;
