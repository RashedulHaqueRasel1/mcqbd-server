import { Router } from 'express';
import {
  createReport,
  getMyReports,
  getAllReports,
  updateReportStatus,
} from '../controllers/report.controller.js';
import { authenticateToken } from '../middlewares/auth.middleware.js';

const router = Router();

router.post('/', authenticateToken, createReport);
router.get('/my-reports', authenticateToken, getMyReports);
router.get('/all', authenticateToken, getAllReports);
router.patch('/:id', authenticateToken, updateReportStatus);

export default router;
