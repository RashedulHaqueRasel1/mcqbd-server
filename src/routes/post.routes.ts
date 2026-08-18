import { Router } from 'express';
import {
  createPost,
  getPosts,
  getPostById,
  votePost,
  likePost,
  deletePost,
  suspendPost,
} from '../controllers/post.controller.js';
import { authenticateToken } from '../middlewares/auth.middleware.js';

const router = Router();

// Public / Feed routes
router.get('/', getPosts);
router.get('/:id', getPostById);

// Protected routes (Require login)
router.post('/', authenticateToken, createPost);
router.post('/:id/vote', authenticateToken, votePost);
router.post('/:id/like', authenticateToken, likePost);
router.patch('/:id/suspend', authenticateToken, suspendPost);
router.delete('/:id', authenticateToken, deletePost);

export default router;
