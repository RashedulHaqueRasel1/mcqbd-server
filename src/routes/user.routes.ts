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
  getLeaderboard,
} from '../controllers/user.controller.js';
import { authenticateToken, optionalAuth } from '../middlewares/auth.middleware.js';
import { restrict } from '../middlewares/restriction.middleware.js';
import { getMyRestrictions } from '../controllers/adminUser.controller.js';

const router = Router();

// Public / Semi-public User Routes
router.get('/check-username', checkUsername);
router.get('/leaderboard', optionalAuth, getLeaderboard);
router.get('/points/history', authenticateToken, getUserPointsHistory);
router.post('/unlock-exam', authenticateToken, restrict('unlock'), unlockModelTest);
// The bans in force on the signed-in user, so the app can show them
router.get('/me/restrictions', authenticateToken, getMyRestrictions);
router.get('/:idOrUsername', optionalAuth, getUserProfile);
router.get('/:idOrUsername/followers', optionalAuth, getFollowers);
router.get('/:idOrUsername/following', optionalAuth, getFollowing);

// Protected User Routes (Require JWT Auth)
router.patch('/profile', authenticateToken, restrict('profile'), updateProfile);
router.patch('/privacy', authenticateToken, updatePrivacySettings);
router.patch('/push-token', authenticateToken, updatePushToken);
router.put('/change-password', authenticateToken, changePassword);
router.post('/:idOrUsername/follow', authenticateToken, restrict('follow'), followUser);
router.post('/:idOrUsername/unfollow', authenticateToken, unfollowUser);
router.patch('/deactivate', authenticateToken, deactivateAccount);
router.delete('/account', authenticateToken, deleteAccount);

export default router;
