import { Request, Response, NextFunction } from 'express';
import { PostService } from '../services/post.service.js';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';

export const createPost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const post = await PostService.createPost(userId, req.body);
    res.status(201).json({
      success: true,
      message: 'MCQ Post created successfully',
      data: post,
    });
  } catch (error) {
    next(error);
  }
};

export const getPosts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await PostService.getPosts(req.query);
    res.status(200).json({
      success: true,
      message: 'MCQ Feed fetched successfully',
      data: result.posts,
      pagination: result.pagination,
    });
  } catch (error) {
    next(error);
  }
};

export const getPostById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const post = await PostService.getPostById(id);
    res.status(200).json({
      success: true,
      message: 'MCQ Post details fetched successfully',
      data: post,
    });
  } catch (error) {
    next(error);
  }
};

export const votePost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = req.params.id as string;
    const { selectedOptionIndex } = req.body;

    const result = await PostService.votePost(id, userId, Number(selectedOptionIndex));
    res.status(200).json({
      success: true,
      message: result.isCorrect ? 'Correct answer! +10 Points rewarded 🎉' : 'Incorrect answer',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const likePost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = req.params.id as string;
    const result = await PostService.likePost(id, userId);
    res.status(200).json({
      success: true,
      message: result.liked ? 'Post liked' : 'Post unliked',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const savePost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = req.params.id as string;
    const result = await PostService.savePost(id, userId);
    res.status(200).json({
      success: true,
      message: result.saved ? 'Post bookmarked' : 'Post removed from bookmarks',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updatePost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = req.params.id as string;
    const post = await PostService.updatePost(id, userId, req.body);
    res.status(200).json({
      success: true,
      message: 'MCQ Post updated successfully',
      data: post,
    });
  } catch (error) {
    next(error);
  }
};

export const deletePost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    const userRole = req.user?.role;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = req.params.id as string;
    const isAdmin = userRole === 'admin';

    await PostService.deletePost(id, userId, isAdmin);
    res.status(200).json({
      success: true,
      message: 'MCQ Post deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const suspendPost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { reason } = req.body;

    const post = await PostService.suspendPost(id, reason);
    res.status(200).json({
      success: true,
      message: 'Post suspended successfully and email notification sent to author',
      data: post,
    });
  } catch (error) {
    next(error);
  }
};

export const getDeletedPosts = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const posts = await PostService.getDeletedPosts();
    res.status(200).json({
      success: true,
      message: 'Soft-deleted posts archive fetched successfully',
      data: posts,
    });
  } catch (error) {
    next(error);
  }
};

export const restorePost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const post = await PostService.restorePost(id);
    res.status(200).json({
      success: true,
      message: 'Post restored successfully',
      data: post,
    });
  } catch (error) {
    next(error);
  }
};
