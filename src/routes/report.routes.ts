import { Router } from 'express';
import {
  createReport,
  getMyReports,
  getAllReports,
  updateReportStatus,
} from '../controllers/report.controller.js';
import { authenticateToken, restrictTo } from '../middlewares/auth.middleware.js';
import { restrict } from '../middlewares/restriction.middleware.js';

const router = Router();

// Support messages stay open: it is how a banned user reaches the admin
router.post('/', authenticateToken, restrict('report', (req) => req.body?.reportType === 'support'), createReport);
router.get('/my-reports', authenticateToken, getMyReports);
// Other people's reports are for admins only
router.get('/all', authenticateToken, restrictTo('admin'), getAllReports);
router.patch('/:id', authenticateToken, restrictTo('admin'), updateReportStatus);

export default router;
