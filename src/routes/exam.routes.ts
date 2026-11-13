import { Router } from 'express';
import { authenticateToken, optionalAuth } from '../middlewares/auth.middleware.js';
import {
  getExamCatalog,
  getExamCatalogItem,
  getChapterSets,
  getExamSet,
  submitExamAttempt,
  getExamAttempt,
  getExamContinue,
} from '../controllers/exam.controller.js';

const router = Router();

// Browsing works without login; logged-in students also get their progress
router.get('/catalog/:category', optionalAuth, getExamCatalog);
router.get('/catalog/:category/:itemId', optionalAuth, getExamCatalogItem);
router.get('/chapters/:chapterId/sets', optionalAuth, getChapterSets);
router.get('/sets/:setId', optionalAuth, getExamSet);

// Results are personal
router.post('/sets/:setId/attempts', authenticateToken, submitExamAttempt);
router.get('/attempts/:attemptId', authenticateToken, getExamAttempt);
router.get('/continue', authenticateToken, getExamContinue);

export default router;
