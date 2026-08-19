import { Post, IPost } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { Comment } from '../models/comment.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { AppError } from '../utils/appError.js';
import { sendPostSuspendedEmail } from '../utils/email.util.js';
import { socketService } from '../socket/socket.service.js';
import { redisClient } from '../config/redis.config.js';
import mongoose from 'mongoose';

export interface CreatePostPayload {
  question: string;
  options: [string, string, string, string];
  correctOptionIndex: number;
  subject: string;
  explanation?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
}

export const calculateOptionStats = (voters: Array<{ selectedOptionIndex: number }>) => {
  const totalVotes = Array.isArray(voters) ? voters.length : 0;
  const optionVoteCounts: [number, number, number, number] = [0, 0, 0, 0];

  if (Array.isArray(voters)) {
    voters.forEach((v) => {
      if (typeof v.selectedOptionIndex === 'number' && v.selectedOptionIndex >= 0 && v.selectedOptionIndex <= 3) {
        optionVoteCounts[v.selectedOptionIndex] += 1;
      }
    });
  }

  const optionPercentages: [number, number, number, number] = optionVoteCounts.map((count) =>
    totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0
  ) as [number, number, number, number];

  return {
    totalVotes,
    optionVoteCounts,
    optionPercentages,
  };
};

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

    const filter: any = { status: 'approved', isDeleted: { $ne: true } };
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

    const processedPosts = await Promise.all(
      posts.map(async (post: any) => {
        const { totalVotes, optionVoteCounts, optionPercentages } = calculateOptionStats(post.voters || []);
        const actualCommentsCount = await Comment.countDocuments({ postId: post._id });
        return {
          ...post,
          commentsCount: actualCommentsCount,
          votersCount: totalVotes,
          optionVoteCounts,
          optionPercentages,
        };
      })
    );

    return {
      posts: processedPosts,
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
  static async getPostById(postId: string): Promise<any> {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID', 400);
    }

    const post = await Post.findById(postId).populate('author', 'name username avatarUrl isVerified points');
    if (!post || post.isDeleted) {
      throw new AppError('MCQ Post not found', 404);
    }

    const postObj: any = post.toObject ? post.toObject() : post;
    const { totalVotes, optionVoteCounts, optionPercentages } = calculateOptionStats(postObj.voters || []);

    return {
      ...postObj,
      votersCount: totalVotes,
      optionVoteCounts,
      optionPercentages,
    };
  }

  /**
   * Vote on an MCQ Post option with Redis Caching and Socket.io Broadcast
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
    const isCorrect = selectedOptionIndex === post.correctOptionIndex;

    if (existingVote) {
      existingVote.selectedOptionIndex = selectedOptionIndex;
      existingVote.isCorrect = isCorrect;
      existingVote.votedAt = new Date();
    } else {
      post.voters.push({
        userId: new mongoose.Types.ObjectId(userId),
        selectedOptionIndex,
        isCorrect,
        votedAt: new Date(),
      });

    }

    await post.save();

    const { totalVotes, optionVoteCounts, optionPercentages } = calculateOptionStats(post.voters);

    // Cache real-time vote stats in Redis
    try {
      if (redisClient.status === 'ready' || redisClient.status === 'connect') {
        await redisClient.set(
          `post:vote_stats:${postId}`,
          JSON.stringify({ totalVotes, optionVoteCounts, optionPercentages }),
          'EX',
          3600
        );
      }
    } catch (err) {
      // Redis caching fallback
    }

    // Broadcast real-time Socket event to all clients
    socketService.emitPostVoteUpdated({
      postId: post._id.toString(),
      votersCount: totalVotes,
      optionVoteCounts,
      optionPercentages,
      voterUserId: userId,
    });

    return {
      isCorrect,
      correctOptionIndex: post.correctOptionIndex,
      selectedOptionIndex,
      explanation: post.explanation || '',
      votersCount: totalVotes,
      optionVoteCounts,
      optionPercentages,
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
        await PointTransaction.create({
          user: new mongoose.Types.ObjectId(authorId.toString()),
          title: 'পোস্টে আনলাইক (পয়েন্ট কর্তন)',
          category: 'কমিউনিটি এঙ্গেজমেন্ট',
          amount: -1,
          type: 'deduct',
          description: `একজন ব্যবহারকারী আপনার পোস্টে রিয়েক্ট পরিবর্তন করায় ১ পয়েন্ট কর্তন হয়েছে।`,
          referenceId: `POST-${post._id.toString().substring(0, 6)}`,
          iconName: 'remove-circle-outline',
        });
      }
    } else {
      post.likes.push(userObjId);
      post.likesCount += 1;
      // Award +1 point to post author for each love react
      if (authorId && mongoose.Types.ObjectId.isValid(authorId.toString())) {
        await User.findByIdAndUpdate(authorId, { $inc: { points: 1 } });
        await PointTransaction.create({
          user: new mongoose.Types.ObjectId(authorId.toString()),
          title: 'কমিউনিটি পোস্টে লাইক লাভ',
          category: 'কমিউনিটি এঙ্গেজমেন্ট',
          amount: 1,
          type: 'earn',
          description: `আপনার শেয়ারকৃত পোস্টটিতে শিক্ষার্থী লাইক প্রদান করেছেন।`,
          referenceId: `POST-${post._id.toString().substring(0, 6)}`,
          iconName: 'heart-outline',
        });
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
   * Save / Bookmark (or Unsave) an MCQ Post
   */
  static async savePost(postId: string, userId: string) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID', 400);
    }

    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    const postObjId = new mongoose.Types.ObjectId(postId);
    const hasSaved = Array.isArray(post.saves) && post.saves.some((id) => id.toString() === userId);

    if (hasSaved) {
      post.saves = post.saves.filter((id) => id.toString() !== userId);
      post.savesCount = Math.max(0, post.savesCount - 1);
      await User.findByIdAndUpdate(userId, { $pull: { savedPosts: postObjId } });
    } else {
      if (!Array.isArray(post.saves)) {
        post.saves = [];
      }
      post.saves.push(userObjId);
      post.savesCount += 1;
      await User.findByIdAndUpdate(userId, { $addToSet: { savedPosts: postObjId } });
    }

    await post.save();

    return {
      saved: !hasSaved,
      savesCount: post.savesCount,
    };
  }

  /**
   * Update MCQ Post (Author only)
   */
  static async updatePost(postId: string, userId: string, payload: Partial<CreatePostPayload>): Promise<IPost> {
    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    if (post.author.toString() !== userId) {
      throw new AppError('You do not have permission to edit this post', 403);
    }

    if (payload.question && payload.question.trim()) {
      post.question = payload.question.trim();
    }
    if (payload.options && payload.options.length === 4) {
      post.options = payload.options.map((opt) => opt.trim()) as [string, string, string, string];
    }
    if (payload.correctOptionIndex !== undefined && payload.correctOptionIndex >= 0 && payload.correctOptionIndex <= 3) {
      post.correctOptionIndex = payload.correctOptionIndex;
    }
    if (payload.subject && payload.subject.trim()) {
      post.subject = payload.subject.trim();
    }
    if (payload.explanation !== undefined) {
      post.explanation = payload.explanation.trim();
    }

    await post.save();
    await post.populate('author', 'name username avatarUrl isVerified points');
    return post;
  }

  /**
   * Soft Delete MCQ Post (Author or Admin)
   */
  static async deletePost(postId: string, userId: string, isAdmin: boolean = false): Promise<void> {
    const post = await Post.findById(postId);
    if (!post || post.isDeleted) {
      throw new AppError('MCQ Post not found', 404);
    }

    if (post.author.toString() !== userId && !isAdmin) {
      throw new AppError('You do not have permission to delete this post', 403);
    }

    post.isDeleted = true;
    post.deletedAt = new Date();
    await post.save();
  }

  /**
   * ADMIN: Get all soft-deleted MCQ posts archive with full comments history
   */
  static async getDeletedPosts(): Promise<any[]> {
    const posts = await Post.find({ isDeleted: true })
      .sort({ deletedAt: -1 })
      .populate('author', 'name username email mobile avatarUrl points')
      .lean();

    const postsWithComments = await Promise.all(
      posts.map(async (post) => {
        const comments = await Comment.find({ postId: post._id })
          .sort({ createdAt: 1 })
          .populate('author', 'name username avatarUrl mobile email points')
          .lean();
        return {
          ...post,
          commentsList: comments,
        };
      })
    );

    return postsWithComments;
  }

  /**
   * ADMIN: Restore a soft-deleted MCQ post
   */
  static async restorePost(postId: string): Promise<IPost> {
    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    post.isDeleted = false;
    post.deletedAt = undefined;
    await post.save();
    return post;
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
    if (author && author._id) {
      // Deduct 10 points penalty for spam or rule violation
      await User.findByIdAndUpdate(author._id, { $inc: { points: -10 } });
      await PointTransaction.create({
        user: author._id,
        title: 'স্প্যাম বা নিয়মভঙ্গ পেনাল্টি',
        category: 'অ্যাডমিন পেনাল্টি',
        amount: -10,
        type: 'deduct',
        description: `নিয়মভঙ্গ বা স্প্যামের কারণে ১০ পয়েন্ট কর্তন করা হয়েছে। কারণ: ${reason.trim()}`,
        referenceId: `PENALTY-${post._id.toString().substring(0, 6)}`,
        iconName: 'warning-outline',
      });
    }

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
