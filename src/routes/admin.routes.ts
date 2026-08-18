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

const router = Router();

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

export default router;
