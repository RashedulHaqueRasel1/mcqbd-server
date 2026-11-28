import { Comment, IComment } from '../models/comment.model.js';
import { Post } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../utils/appError.js';
import { socketService } from '../socket/socket.service.js';
import { sendPushNotification } from '../utils/pushNotification.util.js';
import { NotificationService } from './notification.service.js';
import {
  countVisibleComments,
  isPostVisible,
  POST_UNAVAILABLE,
  PostModerationService,
} from './postModeration.service.js';
import mongoose from 'mongoose';

function formatBengaliTimeAgo(dateInput?: Date | string | number): string {
  if (!dateInput) return 'এখনই';

  const date = new Date(dateInput);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (isNaN(diffInSeconds) || diffInSeconds < 0) return 'এখনই';

  const toBnNum = (num: number): string => {
    const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return String(num).replace(/\d/g, (digit) => bnDigits[parseInt(digit, 10)]);
  };

  const secondsInMin = 60;
  const secondsInHour = 3600;
  const secondsInDay = 86400;
  const secondsInWeek = 604800;
  const secondsInMonth = 2592000;
  const secondsInYear = 31536000;

  if (diffInSeconds < 45) {
    return 'এখনই';
  }

  if (diffInSeconds < secondsInHour) {
    const mins = Math.max(1, Math.floor(diffInSeconds / secondsInMin));
    return `${toBnNum(mins)} মি. আগে`;
  }

  if (diffInSeconds < secondsInDay) {
    const hours = Math.floor(diffInSeconds / secondsInHour);
    return `${toBnNum(hours)} ঘণ্টা আগে`;
  }

  if (diffInSeconds < secondsInWeek) {
    const days = Math.floor(diffInSeconds / secondsInDay);
    return `${toBnNum(days)} দিন আগে`;
  }

  if (diffInSeconds < secondsInMonth) {
    const weeks = Math.floor(diffInSeconds / secondsInWeek);
    return `${toBnNum(weeks)} সপ্তাহ আগে`;
  }

  if (diffInSeconds < secondsInYear) {
    const months = Math.floor(diffInSeconds / secondsInMonth);
    return `${toBnNum(months)} মাস আগে`;
  }

  const years = Math.floor(diffInSeconds / secondsInYear);
  return `${toBnNum(years)} বছর আগে`;
}

export class CommentService {
  /**
   * Fetch all comments and nested replies for a post
   */
  static async getCommentsByPost(postId: string, currentUserId?: string) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid Post ID', 400);
    }

    await PostModerationService.releaseExpired();
    const post = await Post.findById(postId).select('status isDeleted isHidden').lean();
    if (post && !isPostVisible(post)) return [];

    // Replies under a hidden comment are never attached, so they disappear with it
    const allComments = await Comment.find({ postId, isHidden: { $ne: true } })
      .sort({ createdAt: 1 })
      .populate('author', 'name username avatarUrl isVerified')
      .lean();

    // Separate top-level comments and replies
    const topLevel: any[] = [];
    const repliesByParentId: Record<string, any[]> = {};

    for (const item of allComments) {
      const isLiked = currentUserId
        ? Array.isArray(item.likes) && item.likes.some((id: any) => id.toString() === currentUserId)
        : false;
      const isDisliked = currentUserId
        ? Array.isArray(item.dislikes) && item.dislikes.some((id: any) => id.toString() === currentUserId)
        : false;

      const formatted = {
        id: item._id.toString(),
        postId: item.postId.toString(),
        author: (item.author as any)?.name || 'শিক্ষার্থী',
        authorId: (item.author as any)?._id?.toString() || '',
        avatar: (item.author as any)?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        badge: '',
        text: item.text,
        createdAt: item.createdAt,
        timeAgo: formatBengaliTimeAgo(item.createdAt),
        likesCount: item.likesCount || 0,
        dislikesCount: item.dislikesCount || 0,
        isLiked,
        isDisliked,
        replyToUser: item.replyToUser || '',
        replies: [],
      };

      if (item.parentCommentId) {
        const parentIdStr = item.parentCommentId.toString();
        if (!repliesByParentId[parentIdStr]) {
          repliesByParentId[parentIdStr] = [];
        }
        repliesByParentId[parentIdStr].push(formatted);
      } else {
        topLevel.push(formatted);
      }
    }

    // Attach replies to top level comments
    for (const parent of topLevel) {
      parent.replies = repliesByParentId[parent.id] || [];
    }

    return topLevel.reverse();
  }

  /**
   * Create a new Comment or Reply
   */
  static async createComment(payload: {
    userId: string;
    postId: string;
    text: string;
    parentCommentId?: string;
    replyToUser?: string;
  }) {
    const { userId, postId, text, parentCommentId, replyToUser } = payload;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid Post ID', 400);
    }
    if (!text || !text.trim()) {
      throw new AppError('Comment text cannot be empty', 400);
    }

    await PostModerationService.releaseExpired();
    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('Post not found', 404);
    }
    if (!isPostVisible(post)) {
      throw new AppError(POST_UNAVAILABLE, 404);
    }
    if (
      parentCommentId &&
      mongoose.Types.ObjectId.isValid(parentCommentId) &&
      (await Comment.exists({ _id: parentCommentId, isHidden: true }))
    ) {
      throw new AppError('এই মন্তব্যটি আর দেখা যাচ্ছে না', 404);
    }

    const newComment = await Comment.create({
      postId,
      author: userId,
      text: text.trim(),
      parentCommentId: parentCommentId && mongoose.Types.ObjectId.isValid(parentCommentId) ? parentCommentId : null,
      replyToUser: replyToUser?.trim() || '',
    });

    // Update comments count on post
    const totalCommentsCount = await countVisibleComments(post._id);
    post.commentsCount = totalCommentsCount;
    await post.save();

    await newComment.populate('author', 'name username avatarUrl isVerified');

    const authorObj = newComment.author as any;

    const formattedComment = {
      id: newComment._id.toString(),
      postId: newComment.postId.toString(),
      author: authorObj?.name || 'শিক্ষার্থী',
      authorId: authorObj?._id?.toString() || userId,
      avatar: authorObj?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
      badge: '',
      text: newComment.text,
      createdAt: newComment.createdAt,
      timeAgo: 'এখনই',
      likesCount: 0,
      dislikesCount: 0,
      isLiked: false,
      isDisliked: false,
      parentCommentId: newComment.parentCommentId ? newComment.parentCommentId.toString() : null,
      replyToUser: newComment.replyToUser || '',
      replies: [],
    };

    // Emit socket event for live real-time comment update
    socketService.emitCommentCreated({
      postId: post._id.toString(),
      comment: formattedComment,
      commentsCount: totalCommentsCount,
    });

    // Trigger push & DB notification to post author if different user
    const targetUserId = post.author.toString();
    if (targetUserId && targetUserId !== userId) {
      const commentatorName = authorObj?.name || authorObj?.username || 'একজন শিক্ষার্থী';
      NotificationService.createAndDispatch({
        recipientId: targetUserId,
        senderId: userId,
        title: 'নতুন মন্তব্য! 💬',
        message: `${commentatorName}: "${newComment.text.substring(0, 50)}${newComment.text.length > 50 ? '...' : ''}"`,
        type: 'post_comment',
        postId: post._id.toString(),
      }).catch(() => {});
    }

    return formattedComment;
  }

  /**
   * Toggle Like or Dislike on Comment
   */
  static async likeComment(commentId: string, userId: string, action: 'like' | 'dislike' = 'like') {
    const comment = await Comment.findById(commentId);
    if (!comment || comment.isHidden) {
      throw new AppError('Comment not found', 404);
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    if (!Array.isArray(comment.likes)) comment.likes = [];
    if (!Array.isArray(comment.dislikes)) comment.dislikes = [];

    const hasLiked = comment.likes.some((id) => id.toString() === userId);
    const hasDisliked = comment.dislikes.some((id) => id.toString() === userId);

    if (action === 'dislike') {
      if (hasDisliked) {
        comment.dislikes = comment.dislikes.filter((id) => id.toString() !== userId);
        comment.dislikesCount = Math.max(0, comment.dislikesCount - 1);
      } else {
        if (hasLiked) {
          comment.likes = comment.likes.filter((id) => id.toString() !== userId);
          comment.likesCount = Math.max(0, comment.likesCount - 1);
        }
        comment.dislikes.push(userObjId);
        comment.dislikesCount += 1;
      }
    } else {
      if (hasLiked) {
        comment.likes = comment.likes.filter((id) => id.toString() !== userId);
        comment.likesCount = Math.max(0, comment.likesCount - 1);
      } else {
        if (hasDisliked) {
          comment.dislikes = comment.dislikes.filter((id) => id.toString() !== userId);
          comment.dislikesCount = Math.max(0, comment.dislikesCount - 1);
        }
        comment.likes.push(userObjId);
        comment.likesCount += 1;
      }
    }

    await comment.save();

    const newIsLiked = comment.likes.some((id) => id.toString() === userId);
    const newIsDisliked = comment.dislikes.some((id) => id.toString() === userId);

    socketService.emitCommentLikeUpdated({
      postId: comment.postId.toString(),
      commentId: comment._id.toString(),
      likesCount: comment.likesCount,
      dislikesCount: comment.dislikesCount,
      userId,
      liked: newIsLiked,
      disliked: newIsDisliked,
    });

    return {
      liked: newIsLiked,
      disliked: newIsDisliked,
      likesCount: comment.likesCount,
      dislikesCount: comment.dislikesCount,
    };
  }

  /**
   * Update comment text (Author only)
   */
  static async updateComment(commentId: string, userId: string, text: string) {
    if (!text || !text.trim()) {
      throw new AppError('Comment text cannot be empty', 400);
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new AppError('Comment not found', 404);
    }

    if (comment.author.toString() !== userId) {
      throw new AppError('You can only edit your own comment', 403);
    }
    if (comment.isHidden) {
      throw new AppError('অ্যাডমিন লুকিয়ে রাখা মন্তব্য বদলানো যায় না', 403);
    }

    comment.text = text.trim();
    await comment.save();

    socketService.emitCommentUpdated({
      postId: comment.postId.toString(),
      commentId: comment._id.toString(),
      text: comment.text,
    });

    return comment;
  }

  /**
   * Delete comment (Author or Admin)
   */
  static async deleteComment(commentId: string, userId: string, isAdmin = false) {
    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new AppError('Comment not found', 404);
    }

    if (comment.author.toString() !== userId && !isAdmin) {
      throw new AppError('You do not have permission to delete this comment', 403);
    }

    const postId = comment.postId.toString();

    // Also delete any nested replies if top level comment
    await Comment.deleteMany({
      $or: [{ _id: commentId }, { parentCommentId: commentId }],
    });

    // Update comments count on post
    const remainingCommentsCount = await countVisibleComments(comment.postId);
    await Post.findByIdAndUpdate(postId, { commentsCount: remainingCommentsCount });

    socketService.emitCommentDeleted({
      postId,
      commentId,
      commentsCount: remainingCommentsCount,
    });

    return { success: true };
  }
}
