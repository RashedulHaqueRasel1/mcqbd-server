import { Router } from 'express';
import {
  getUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../controllers/notification.controller.js';
import { authenticateToken } from '../middlewares/auth.middleware.js';

const router = Router();

// All Notification routes require JWT Authentication
router.use(authenticateToken);

router.get('/', getUserNotifications);
router.get('/preferences', getNotificationPreferences);
router.patch('/preferences', updateNotificationPreferences);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);

export default router;
