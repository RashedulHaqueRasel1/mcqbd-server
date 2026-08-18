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
  suspendPost,
} from '../controllers/post.controller.js';
import { authenticateToken } from '../middlewares/auth.middleware.js';

const router = Router();

// Public / Feed routes
router.get('/', getPosts);
router.get('/:id', getPostById);

// Protected routes (Require login)
router.post('/', authenticateToken, createPost);
router.put('/:id', authenticateToken, updatePost);
router.patch('/:id', authenticateToken, updatePost);
router.post('/:id/vote', authenticateToken, votePost);
router.post('/:id/like', authenticateToken, likePost);
router.post('/:id/save', authenticateToken, savePost);
router.patch('/:id/suspend', authenticateToken, suspendPost);
router.delete('/:id', authenticateToken, deletePost);

export default router;
