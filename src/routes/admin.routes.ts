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
  getAdminSettings,
  updateAdminSettings,
} from '../controllers/admin.controller.js';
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
} from '../controllers/exam.controller.js';
import { authenticateToken, restrictTo } from '../middlewares/auth.middleware.js';

const router = Router();

// Every admin route needs a logged-in admin
router.use(authenticateToken, restrictTo('admin'));

// Dashboard & System Settings
router.get('/dashboard/overview', getDashboardOverview);
router.get('/users', getAdminUsersList);
router.get('/settings', getAdminSettings);
router.patch('/settings', updateAdminSettings);
router.post('/settings', updateAdminSettings);

// Admin Question Reports & Soft-deleted Posts Archive APIs
router.get('/reports/questions', getAllReports);
router.patch('/reports/questions/:id', updateReportStatus);
router.post('/reports/notice', sendReportNotice);
router.get('/posts/deleted', getDeletedPosts);
router.patch('/posts/deleted/:id/restore', restorePost);

// Admin dynamic category & batch management APIs
router.post('/categories', createCategory);
router.patch('/categories/:id', updateCategory);
router.delete('/categories/:id', deleteCategory);
router.post('/batches', createBatch);
router.patch('/batches/:id', updateBatch);
router.delete('/batches/:id', deleteBatch);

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

export default router;
