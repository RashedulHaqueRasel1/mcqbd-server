import { Router } from 'express';
import {
  createCategory,
  updateCategory,
  createBatch,
  updateBatch,
} from '../controllers/category.controller.js';
import {
  getDashboardOverview,
  getAdminSettings,
  updateAdminSettings,
} from '../controllers/admin.controller.js';

const router = Router();

// Dashboard & System Settings
router.get('/dashboard/overview', getDashboardOverview);
router.get('/settings', getAdminSettings);
router.patch('/settings', updateAdminSettings);
router.post('/settings', updateAdminSettings);

// Admin dynamic category & batch management APIs
router.post('/categories', createCategory);
router.patch('/categories/:id', updateCategory);
router.post('/batches', createBatch);
router.patch('/batches/:id', updateBatch);

export default router;
