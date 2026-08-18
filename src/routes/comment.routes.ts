import { Router } from 'express';
import {
  getCommentsByPost,
  createComment,
  likeComment,
  updateComment,
  deleteComment,
} from '../controllers/comment.controller.js';
import { authenticateToken, optionalAuth } from '../middlewares/auth.middleware.js';

const router = Router();

router.get('/post/:postId', optionalAuth, getCommentsByPost);
router.post('/', authenticateToken, createComment);
router.post('/:id/like', authenticateToken, likeComment);
router.patch('/:id', authenticateToken, updateComment);
router.delete('/:id', authenticateToken, deleteComment);

export default router;
