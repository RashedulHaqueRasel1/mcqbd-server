import { Router } from 'express';
import {
  createCategory,
  updateCategory,
  deleteCategory,
  createBatch,
  updateBatch,
  deleteBatch,
} from '../controllers/category.controller.js';
import {
  getDashboardOverview,
  getAdminUsersList,
  getAdminUserDetail,
  toggleAdminUserStatus,
  getAdminSettings,
  updateAdminSettings,
  getAdminLeaderboard,
  adminGrantRewardPoints,
  adminAdjustUserPoints,
  adminGetUserPoints,
  getAdminTickets,
  replyAdminTicket,
  getAdminNotificationHistory,
  sendAdminNotificationBroadcast,
  updateAdminCommunityPostStatus,
  adminCreateCommunityPost,
  adminUploadImage,
} from '../controllers/admin.controller.js';
import {
  getAdminBanners,
  createAdminBanner,
  updateAdminBanner,
  deleteAdminBanner,
  updateAdminBannerSettings,
} from '../controllers/banner.controller.js';
import {
  getAllReports,
  updateReportStatus,
  sendReportNotice,
} from '../controllers/report.controller.js';
import {
  getDeletedPosts,
  restorePost,
} from '../controllers/post.controller.js';
import {
  adminExamStats,
  adminListSubjects,
  adminCreateSubject,
  adminUpdateSubject,
  adminDeleteSubject,
  adminListChapters,
  adminCreateChapter,
  adminUpdateChapter,
  adminDeleteChapter,
  adminListSources,
  adminCreateSource,
  adminUpdateSource,
  adminDeleteSource,
  adminListQuestions,
  adminCreateQuestion,
  adminBulkCreateQuestions,
  adminUpdateQuestion,
  adminDeleteQuestion,
  adminListSets,
  adminGetSet,
  adminCreateSet,
  adminUpdateSet,
  adminDeleteSet,
  adminSetBulkPrice,
} from '../controllers/exam.controller.js';
import { authenticateToken, restrictTo } from '../middlewares/auth.middleware.js';
import {
  adminGetUserProfile,
  adminUpdateUser,
  adminIssueOneTimePassword,
  adminGetUserAttempts,
  adminGetUserAttempt,
  adminGetPostEngagement,
  adminListCommunityPosts,
  adminGetCommunityPost,
  adminSuspendPost,
  adminRestorePost,
  adminSetPostVisibility,
  adminSetCommentVisibility,
  adminGetUnlockedSets,
  adminGrantSet,
  adminRevokeSet,
  adminGetUserPosts,
  adminGetRestrictions,
  adminCreateRestriction,
  adminLiftRestriction,
  adminListReports,
  adminGetReport,
  adminDecideReport,
} from '../controllers/adminUser.controller.js';
import { socketService } from '../socket/socket.service.js';

const router = Router();

// Every admin route needs a logged-in admin
router.use(authenticateToken, restrictTo('admin'));

// After a successful change to exams or banners, open apps reload what they show
router.use((req, res, next) => {
  const area = req.path.startsWith('/exams/') ? 'exams' : req.path.startsWith('/banners') ? 'banners' : null;
  if (area && req.method !== 'GET' && !req.path.endsWith('/upload')) {
    res.on('finish', () => {
      if (res.statusCode < 300) socketService.emitContentUpdated(area);
    });
  }
  next();
});

// Dashboard & System Settings
router.get('/dashboard/overview', getDashboardOverview);
router.get('/users', getAdminUsersList);
router.get('/users/:id', getAdminUserDetail);
router.patch('/users/:id/status', toggleAdminUserStatus);
router.get('/settings', getAdminSettings);
router.patch('/settings', updateAdminSettings);
router.post('/settings', updateAdminSettings);

// Leaderboard & User Reward Points
router.get('/leaderboard', getAdminLeaderboard);
router.post('/users/:userId/reward-points', adminGrantRewardPoints);
router.get('/users/:userId/points', adminGetUserPoints);
router.post('/users/:userId/points', adminAdjustUserPoints);

// One user's full profile and everything that can be changed on it
router.get('/users/profile/:username', adminGetUserProfile);
router.patch('/users/:userId', adminUpdateUser);
router.post('/users/:userId/password', adminIssueOneTimePassword);
router.get('/users/:userId/attempts', adminGetUserAttempts);
router.get('/users/:userId/attempts/:attemptId', adminGetUserAttempt);
router.get('/users/:userId/unlocked-sets', adminGetUnlockedSets);
router.post('/users/:userId/unlocked-sets', adminGrantSet);
router.delete('/users/:userId/unlocked-sets/:setId', adminRevokeSet);
router.get('/users/:userId/posts', adminGetUserPosts);
router.get('/users/:userId/restrictions', adminGetRestrictions);
router.post('/users/:userId/restrictions', adminCreateRestriction);
router.post('/users/:userId/restrictions/:restrictionId/lift', adminLiftRestriction);

// Admin Question Reports, Support Tickets & Soft-deleted Posts Archive APIs
router.get('/reports/questions', getAllReports);
router.patch('/reports/questions/:id', updateReportStatus);
router.post('/reports/notice', sendReportNotice);
router.get('/reports', adminListReports);
router.get('/reports/:reportId', adminGetReport);
router.post('/reports/:reportId/decide', adminDecideReport);
router.get('/tickets', getAdminTickets);
router.patch('/tickets/:id/reply', replyAdminTicket);
router.get('/posts/deleted', getDeletedPosts);
router.patch('/posts/deleted/:id/restore', restorePost);

// Admin dynamic category & batch management APIs
router.post('/categories', createCategory);
router.patch('/categories/:id', updateCategory);
router.delete('/categories/:id', deleteCategory);
router.post('/batches', createBatch);
router.patch('/batches/:id', updateBatch);
router.delete('/batches/:id', deleteBatch);

// Banners Management
router.get('/banners', getAdminBanners);
router.put('/banners/settings', updateAdminBannerSettings);
router.post('/banners', createAdminBanner);
router.patch('/banners/:id', updateAdminBanner);
router.delete('/banners/:id', deleteAdminBanner);

// Broadcast Notifications
router.get('/notifications/history', getAdminNotificationHistory);
router.post('/notifications/broadcast', sendAdminNotificationBroadcast);

// Community Posts Moderation
router.get('/community-posts', adminListCommunityPosts);
router.post('/community-posts', adminCreateCommunityPost);
router.patch('/community-posts/comments/:commentId/visibility', adminSetCommentVisibility);
router.get('/community-posts/:postId', adminGetCommunityPost);
router.patch('/community-posts/:id', updateAdminCommunityPostStatus);
router.get('/community-posts/:postId/engagement', adminGetPostEngagement);
router.post('/community-posts/:postId/suspend', adminSuspendPost);
router.post('/community-posts/:postId/restore', adminRestorePost);
router.patch('/community-posts/:postId/visibility', adminSetPostVisibility);

// Practice exam content management
router.get('/exams/stats', adminExamStats);
router.get('/exams/subjects', adminListSubjects);
router.post('/exams/subjects', adminCreateSubject);
router.patch('/exams/subjects/:id', adminUpdateSubject);
router.delete('/exams/subjects/:id', adminDeleteSubject);
router.get('/exams/chapters', adminListChapters);
router.post('/exams/chapters', adminCreateChapter);
router.patch('/exams/chapters/:id', adminUpdateChapter);
router.delete('/exams/chapters/:id', adminDeleteChapter);
router.get('/exams/sources', adminListSources);
router.post('/exams/sources', adminCreateSource);
router.patch('/exams/sources/:id', adminUpdateSource);
router.delete('/exams/sources/:id', adminDeleteSource);
router.get('/exams/questions', adminListQuestions);
router.post('/exams/questions', adminCreateQuestion);
router.post('/exams/questions/bulk', adminBulkCreateQuestions);
router.patch('/exams/questions/:id', adminUpdateQuestion);
router.delete('/exams/questions/:id', adminDeleteQuestion);
router.get('/exams/sets', adminListSets);
router.get('/exams/sets/:id', adminGetSet);
router.post('/exams/sets', adminCreateSet);
router.patch('/exams/sets/:id', adminUpdateSet);
router.delete('/exams/sets/:id', adminDeleteSet);
router.patch('/exams/pricing', adminSetBulkPrice);

// File & Image uploads to Cloudinary
router.post('/upload', adminUploadImage);
router.post('/exams/upload', adminUploadImage);

export default router;
