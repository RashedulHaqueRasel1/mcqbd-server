import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { CommentService } from '../services/comment.service.js';

export const getCommentsByPost = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const postId = req.params.postId as string;
    const currentUserId = req.user?.userId;
    const comments = await CommentService.getCommentsByPost(postId, currentUserId);
    res.status(200).json({
      success: true,
      message: 'Comments fetched successfully',
      data: comments,
    });
  } catch (error) {
    next(error);
  }
};

export const createComment = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const { postId, text, parentCommentId, replyToUser } = req.body;
    const comment = await CommentService.createComment({
      userId,
      postId,
      text,
      parentCommentId,
      replyToUser,
    });

    res.status(201).json({
      success: true,
      message: 'Comment posted successfully',
      data: comment,
    });
  } catch (error) {
    next(error);
  }
};

export const likeComment = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const commentId = req.params.id as string;
    const action = (req.body.action === 'dislike' ? 'dislike' : 'like') as 'like' | 'dislike';
    const result = await CommentService.likeComment(commentId, userId, action);

    res.status(200).json({
      success: true,
      message: 'Comment like updated',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updateComment = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const commentId = req.params.id as string;
    const { text } = req.body;
    const updated = await CommentService.updateComment(commentId, userId, text);

    res.status(200).json({
      success: true,
      message: 'কমেন্ট সফলভাবে এডিট করা হয়েছে!',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteComment = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const commentId = req.params.id as string;
    const isAdmin = req.user?.role === 'admin';
    await CommentService.deleteComment(commentId, userId, isAdmin);

    res.status(200).json({
      success: true,
      message: 'কমেন্ট সফলভাবে মুছে ফেলা হয়েছে',
    });
  } catch (error) {
    next(error);
  }
};
