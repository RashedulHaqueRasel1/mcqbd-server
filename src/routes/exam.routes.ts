import { Router } from 'express';
import { authenticateToken, optionalAuth } from '../middlewares/auth.middleware.js';
import { restrict } from '../middlewares/restriction.middleware.js';
import {
  getExamCatalog,
  getExamCatalogItem,
  getChapterSets,
  getExamSet,
  unlockExamSet,
  submitExamAttempt,
  getExamAttempt,
  getExamContinue,
  getMyExamHistory,
  searchExams,
  getSavedQuestions,
  saveQuestions,
  removeSavedQuestion,
  getLatestSets,
} from '../controllers/exam.controller.js';

const router = Router();

// Global search across exams, subjects, universities & boards
router.get('/search', optionalAuth, searchExams);

// The sets the admin published most recently, for the home screen
router.get('/latest', getLatestSets);

// Browsing works without login; logged-in students also get their progress
router.get('/catalog/:category', optionalAuth, getExamCatalog);
router.get('/catalog/:category/:itemId', optionalAuth, getExamCatalogItem);
router.get('/chapters/:chapterId/sets', optionalAuth, getChapterSets);
router.get('/sets/:setId', optionalAuth, restrict('exam'), getExamSet);

// Results & Attempts are personal
router.get('/attempts/my-history', authenticateToken, getMyExamHistory);
router.post('/sets/:setId/unlock', authenticateToken, restrict('unlock'), unlockExamSet);
router.post('/sets/:setId/attempts', authenticateToken, restrict('exam'), submitExamAttempt);
router.get('/attempts/:attemptId', authenticateToken, getExamAttempt);
router.get('/continue', authenticateToken, getExamContinue);

// Questions kept to look at later
router.get('/saved', authenticateToken, getSavedQuestions);
router.post('/saved', authenticateToken, saveQuestions);
router.delete('/saved/:questionId', authenticateToken, removeSavedQuestion);

export default router;
