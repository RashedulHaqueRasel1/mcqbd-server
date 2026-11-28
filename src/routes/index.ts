import { Router } from 'express';
import { getPublicBanners } from '../controllers/banner.controller.js';
import { getAllBatches } from '../controllers/category.controller.js';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import categoryRoutes from './category.routes.js';
import adminRoutes from './admin.routes.js';
import userRoutes from './user.routes.js';
import postRoutes from './post.routes.js';
import commentRoutes from './comment.routes.js';
import reportRoutes from './report.routes.js';
import notificationRoutes from './notification.routes.js';
import examRoutes from './exam.routes.js';
import searchRoutes from './search.routes.js';

const router = Router();

// Mount API routes under /api/v1
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/categories', categoryRoutes);
router.use('/admin', adminRoutes);
router.use('/posts', postRoutes);
router.use('/comments', commentRoutes);
router.use('/reports', reportRoutes);
router.use('/notifications', notificationRoutes);
router.use('/exams', examRoutes);
router.use('/search', searchRoutes);
router.get('/batches', getAllBatches);

// Public banners endpoint for mobile app / web client
router.get('/banners', getPublicBanners);

export default router;
