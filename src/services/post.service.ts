import { Post, IPost } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../utils/appError.js';
import { sendPostSuspendedEmail } from '../utils/email.util.js';
import { socketService } from '../socket/socket.service.js';
import mongoose from 'mongoose';

export interface CreatePostPayload {
  question: string;
  options: [string, string, string, string];
  correctOptionIndex: number;
  subject: string;
  explanation?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
}

export class PostService {
  /**
   * Create a new Community MCQ Post
   */
  static async createPost(userId: string, payload: CreatePostPayload): Promise<IPost> {
    const { question, options, correctOptionIndex, subject, explanation, difficulty } = payload;

    if (!question || !question.trim()) {
      throw new AppError('Question text is required', 400);
    }
    if (!options || options.length !== 4 || options.some((opt) => !opt.trim())) {
      throw new AppError('All 4 options must be non-empty strings', 400);
    }
    if (correctOptionIndex === undefined || correctOptionIndex < 0 || correctOptionIndex > 3) {
      throw new AppError('Valid correctOptionIndex (0-3) is required', 400);
    }
    if (!subject || !subject.trim()) {
      throw new AppError('Subject is required', 400);
    }

    const post = await Post.create({
      author: userId,
      question: question.trim(),
      options: options.map((opt) => opt.trim()) as [string, string, string, string],
      correctOptionIndex,
      subject: subject.trim(),
      explanation: explanation?.trim() || '',
      difficulty: difficulty || 'medium',
      status: 'approved', // Auto-approve community posts
    });

    // Populate author details
    await post.populate('author', 'name username avatarUrl isVerified points');

    // Emit socket event for real-time feed update
    socketService.emitPostCreated(post);

    return post;
  }

  /**
   * Get paginated community MCQ posts feed
   */
  static async getPosts(query: {
    page?: number;
    limit?: number;
    subject?: string;
    difficulty?: string;
    author?: string;
    likedBy?: string;
    savedBy?: string;
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const filter: any = { status: 'approved' };
    if (query.subject && query.subject !== 'all') {
      filter.subject = query.subject;
    }
    if (query.difficulty && query.difficulty !== 'all') {
      filter.difficulty = query.difficulty;
    }
    if (query.author) {
      filter.author = query.author;
    }
    if (query.likedBy) {
      filter.likes = query.likedBy;
    }
    if (query.savedBy) {
      filter.saves = query.savedBy;
    }

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('author', 'name username avatarUrl isVerified points')
        .lean(),
      Post.countDocuments(filter),
    ]);

    return {
      posts,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get single MCQ post by ID
   */
  static async getPostById(postId: string): Promise<IPost> {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID', 400);
    }

    const post = await Post.findById(postId).populate('author', 'name username avatarUrl isVerified points');
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    return post;
  }

  /**
   * Vote on an MCQ Post option
   */
  static async votePost(postId: string, userId: string, selectedOptionIndex: number) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID', 400);
    }
    if (selectedOptionIndex < 0 || selectedOptionIndex > 3) {
      throw new AppError('Invalid option index (must be 0-3)', 400);
    }

    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    // Check if user already voted
    const existingVote = post.voters.find((v) => v.userId.toString() === userId);
    if (existingVote) {
      throw new AppError('You have already voted on this MCQ question', 400);
    }

    const isCorrect = selectedOptionIndex === post.correctOptionIndex;

    post.voters.push({
      userId: new mongoose.Types.ObjectId(userId),
      selectedOptionIndex,
      isCorrect,
      votedAt: new Date(),
    });

    await post.save();

    // Reward points to user for participating
    if (isCorrect) {
      await User.findByIdAndUpdate(userId, { $inc: { points: 10 } });
    }

    return {
      isCorrect,
      correctOptionIndex: post.correctOptionIndex,
      selectedOptionIndex,
      explanation: post.explanation || '',
      votersCount: post.voters.length,
    };
  }

  /**
   * Like / Unlike an MCQ Post
   */
  static async likePost(postId: string, userId: string) {
    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    const authorId = (post.author as any)?._id || post.author;
    const hasLiked = post.likes.some((id) => id.toString() === userId);

    if (hasLiked) {
      post.likes = post.likes.filter((id) => id.toString() !== userId);
      post.likesCount = Math.max(0, post.likesCount - 1);
      // Deduct 1 point from post author when post is unliked
      if (authorId && mongoose.Types.ObjectId.isValid(authorId.toString())) {
        await User.findByIdAndUpdate(authorId, { $inc: { points: -1 } });
      }
    } else {
      post.likes.push(userObjId);
      post.likesCount += 1;
      // Award +1 point to post author for each love react
      if (authorId && mongoose.Types.ObjectId.isValid(authorId.toString())) {
        await User.findByIdAndUpdate(authorId, { $inc: { points: 1 } });
      }
    }

    await post.save();

    const authorIdStr = authorId?.toString?.() || authorId;
    let authorTotalLikes = 0;
    if (authorIdStr && mongoose.Types.ObjectId.isValid(authorIdStr)) {
      const totalRes = await Post.aggregate([
        { $match: { author: new mongoose.Types.ObjectId(authorIdStr) } },
        { $group: { _id: null, total: { $sum: '$likesCount' } } },
      ]);
      authorTotalLikes = totalRes[0]?.total || 0;
    }

    socketService.emitPostLikeUpdated({
      postId: post._id.toString(),
      likesCount: post.likesCount,
      likedByUserId: userId,
      authorId: authorIdStr,
      isLiked: !hasLiked,
      authorTotalLikes,
    });

    return {
      liked: !hasLiked,
      likesCount: post.likesCount,
    };
  }

  /**
   * Delete MCQ Post (Author or Admin)
   */
  static async deletePost(postId: string, userId: string, isAdmin: boolean = false): Promise<void> {
    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    if (post.author.toString() !== userId && !isAdmin) {
      throw new AppError('You do not have permission to delete this post', 403);
    }

    await Post.findByIdAndDelete(postId);
  }

  /**
   * ADMIN: Suspend / Disable a Community MCQ Post and send email to author
   */
  static async suspendPost(postId: string, reason: string): Promise<IPost> {
    if (!reason || !reason.trim()) {
      throw new AppError('Suspension reason is required', 400);
    }

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findById(postId).populate('author', 'name email username');
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    post.status = 'suspended';
    post.suspensionReason = reason.trim();
    await post.save();

    const author: any = post.author;
    if (author && author.email) {
      await sendPostSuspendedEmail(
        author.email,
        author.name || 'MCQ BD User',
        post.question,
        reason.trim()
      );
    }

    return post;
  }
}
