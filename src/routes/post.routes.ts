import { Router } from 'express';
import {
  createPost,
  getPosts,
  getPostById,
  votePost,
  likePost,
  savePost,
  updatePost,
  deletePost,
} from '../controllers/post.controller.js';
import { authenticateToken, optionalAuth } from '../middlewares/auth.middleware.js';
import { restrict } from '../middlewares/restriction.middleware.js';

const router = Router();

// Public / Feed routes
router.get('/', getPosts);
router.get('/:id', optionalAuth, getPostById);

// Protected routes (Require login)
router.post('/', authenticateToken, restrict('post'), createPost);
router.put('/:id', authenticateToken, restrict('post'), updatePost);
router.patch('/:id', authenticateToken, restrict('post'), updatePost);
router.post('/:id/vote', authenticateToken, restrict('vote'), votePost);
router.post('/:id/like', authenticateToken, restrict('like'), likePost);
router.post('/:id/save', authenticateToken, savePost);
router.delete('/:id', authenticateToken, deletePost);

export default router;
