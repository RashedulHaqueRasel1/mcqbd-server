import { Router } from 'express';
import {
  getCommentsByPost,
  createComment,
  likeComment,
  updateComment,
  deleteComment,
} from '../controllers/comment.controller.js';
import { authenticateToken, optionalAuth } from '../middlewares/auth.middleware.js';
import { restrict } from '../middlewares/restriction.middleware.js';

const router = Router();

router.get('/post/:postId', optionalAuth, getCommentsByPost);
router.post('/', authenticateToken, restrict('comment'), createComment);
router.post('/:id/like', authenticateToken, restrict('like'), likeComment);
router.patch('/:id', authenticateToken, restrict('comment'), updateComment);
router.delete('/:id', authenticateToken, deleteComment);

export default router;
