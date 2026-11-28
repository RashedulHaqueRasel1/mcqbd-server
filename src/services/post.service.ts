import { Post, IPost } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { Comment } from '../models/comment.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { AppError } from '../utils/appError.js';
import { socketService } from '../socket/socket.service.js';
import { redisClient } from '../config/redis.config.js';
import { voteQueue } from '../queues/vote.queue.js';
import { sendPushNotification } from '../utils/pushNotification.util.js';
import { NotificationService } from './notification.service.js';
import {
  countVisibleComments,
  isPostVisible,
  POST_UNAVAILABLE,
  PostModerationService,
  visiblePosts,
} from './postModeration.service.js';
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

/** Posts this new are shown first, newest at the top */
const FRESH_MS = 48 * 60 * 60 * 1000;

// A small, fast string hash (FNV-1a): enough to shuffle, not for secrets
const hashOf = (text: string) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
};

/** Ids in feed order: the new posts newest first, then everything older in a shuffle set by `seed` */
export const mixedOrder = (
  rows: { _id: unknown; createdAt: Date }[],
  openedAt: Date,
  seed: string
): string[] => {
  const since = openedAt.getTime() - FRESH_MS;
  const isFresh = (r: { createdAt: Date }) => new Date(r.createdAt).getTime() >= since;
  const fresh = rows.filter(isFresh).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const older = rows
    .filter((r) => !isFresh(r))
    .map((r) => ({ r, rank: hashOf(`${seed}:${String(r._id)}`) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ r }) => r);
  return [...fresh, ...older].map((r) => String(r._id));
};

export class PostService {
  /**
   * Create a new Community MCQ Post
   */
  static async createPost(
    userId: string,
    payload: CreatePostPayload,
    /** Set by the server only, never taken from the request */
    flags: { isVerified?: boolean } = {}
  ): Promise<IPost> {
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
      isVerified: flags.isVerified === true,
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
    /** "mixed": new posts first, older ones shuffled (the home feed) */
    feed?: string;
    /** The same seed gives the same shuffle, page after page */
    seed?: string;
    /** When this visit to the feed began (ISO date) */
    until?: string;
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    await PostModerationService.releaseExpired();
    const filter: any = visiblePosts();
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

    let posts: any[];
    let total: number;
    if (query.feed === 'mixed') {
      // Posts made after the student opened the feed wait for the next refresh,
      // so pages already loaded do not shift under their finger
      const until = new Date(query.until ?? '');
      const openedAt = Number.isNaN(until.getTime()) ? new Date() : until;
      filter.createdAt = { $lte: openedAt };
      const order = mixedOrder(
        await Post.find(filter).select('_id createdAt').lean(),
        openedAt,
        String(query.seed ?? '').slice(0, 40)
      );
      total = order.length;
      const ids = order.slice(skip, skip + limit);
      const found = await Post.find({ _id: { $in: ids } })
        .populate('author', 'name username avatarUrl isVerified points')
        .lean();
      const byId = new Map(found.map((p) => [String(p._id), p]));
      posts = ids.map((id) => byId.get(id)).filter(Boolean);
    } else {
      [posts, total] = await Promise.all([
        Post.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .populate('author', 'name username avatarUrl isVerified points')
          .lean(),
        Post.countDocuments(filter),
      ]);
    }

    const processedPosts = await Promise.all(
      posts.map(async (post: any) => {
        const { totalVotes, optionVoteCounts, optionPercentages } = calculateOptionStats(post.voters || []);
        const actualCommentsCount = await countVisibleComments(post._id);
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
  static async getPostById(postId: string, isAdmin = false): Promise<any> {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID', 400);
    }

    await PostModerationService.releaseExpired();
    const post = await Post.findById(postId).populate('author', 'name username avatarUrl isVerified points');
    if (!post || post.isDeleted) {
      throw new AppError('MCQ Post not found', 404);
    }
    // Suspended, hidden and unapproved posts can only be opened by an admin
    if (!isAdmin && !isPostVisible(post)) {
      throw new AppError(POST_UNAVAILABLE, 404);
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
   * Vote on an MCQ Post option with High-Concurrency Redis Batch Ingestion
   */
  static async votePost(postId: string, userId: string, selectedOptionIndex: number) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID', 400);
    }
    if (selectedOptionIndex < 0 || selectedOptionIndex > 3) {
      throw new AppError('Invalid option index (must be 0-3)', 400);
    }

    let correctOptionIndex = 0;
    let explanation = '';
    let isCorrect = false;

    // 1. Fetch Post Option details (Utilize Redis cache for sub-millisecond lookup)
    const redisCacheKey = `post:info:${postId}`;
    let cachedPostInfo: any = null;

    try {
      if (redisClient.status === 'ready' || redisClient.status === 'connect') {
        const rawInfo = await redisClient.get(redisCacheKey);
        if (rawInfo) {
          cachedPostInfo = JSON.parse(rawInfo);
        }
      }
    } catch (e) {
      // Redis bypass fallback
    }

    if (!cachedPostInfo) {
      await PostModerationService.releaseExpired();
      const post = await Post.findById(postId).select('correctOptionIndex explanation status isDeleted isHidden').lean();
      if (!post || post.isDeleted) {
        throw new AppError('MCQ Post not found', 404);
      }
      if (!isPostVisible(post)) {
        throw new AppError(POST_UNAVAILABLE, 404);
      }
      cachedPostInfo = {
        correctOptionIndex: post.correctOptionIndex,
        explanation: post.explanation || '',
      };
      // Cache post basic info in Redis for 1 hour
      try {
        if (redisClient.status === 'ready' || redisClient.status === 'connect') {
          await redisClient.set(redisCacheKey, JSON.stringify(cachedPostInfo), 'EX', 3600);
        }
      } catch (e) {}
    }

    correctOptionIndex = cachedPostInfo.correctOptionIndex;
    explanation = cachedPostInfo.explanation;
    isCorrect = selectedOptionIndex === correctOptionIndex;

    // 2. Manage Realtime Vote Stats in Redis for Sub-5ms calculation
    const statsCacheKey = `post:vote_stats:${postId}`;
    let totalVotes = 0;
    let optionVoteCounts: [number, number, number, number] = [0, 0, 0, 0];
    let optionPercentages: [number, number, number, number] = [0, 0, 0, 0];

    let cachedStats: any = null;
    try {
      if (redisClient.status === 'ready' || redisClient.status === 'connect') {
        const rawStats = await redisClient.get(statsCacheKey);
        if (rawStats) {
          cachedStats = JSON.parse(rawStats);
        }
      }
    } catch (e) {}

    if (!cachedStats) {
      // Load current voters from DB to initialize Redis stats
      const dbPost = await Post.findById(postId).select('voters').lean();
      if (dbPost && Array.isArray(dbPost.voters)) {
        const calculated = calculateOptionStats(dbPost.voters);
        totalVotes = calculated.totalVotes;
        optionVoteCounts = calculated.optionVoteCounts;
        optionPercentages = calculated.optionPercentages;

        // Populate Redis voter tracking map
        try {
          if (redisClient.status === 'ready' || redisClient.status === 'connect') {
            const pipeline = redisClient.pipeline();
            dbPost.voters.forEach((v: any) => {
              pipeline.hset(`post:voters:${postId}`, v.userId.toString(), v.selectedOptionIndex);
            });
            pipeline.exec();
          }
        } catch (e) {}
      }
    } else {
      totalVotes = cachedStats.totalVotes;
      optionVoteCounts = [...cachedStats.optionVoteCounts] as [number, number, number, number];
    }

    // Check if user previously voted in Redis
    let previousOption: number | null = null;
    try {
      if (redisClient.status === 'ready' || redisClient.status === 'connect') {
        const prevStr = await redisClient.hget(`post:voters:${postId}`, userId);
        if (prevStr !== null && prevStr !== undefined) {
          previousOption = Number(prevStr);
        }
      }
    } catch (e) {}

    if (previousOption !== null && previousOption >= 0 && previousOption <= 3) {
      // Adjust existing vote stats
      if (previousOption !== selectedOptionIndex) {
        optionVoteCounts[previousOption] = Math.max(0, optionVoteCounts[previousOption] - 1);
        optionVoteCounts[selectedOptionIndex] += 1;
      }
    } else {
      // New vote
      totalVotes += 1;
      optionVoteCounts[selectedOptionIndex] += 1;
    }

    optionPercentages = optionVoteCounts.map((count) =>
      totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0
    ) as [number, number, number, number];

    // Save updated stats back to Redis
    try {
      if (redisClient.status === 'ready' || redisClient.status === 'connect') {
        await redisClient.set(
          statsCacheKey,
          JSON.stringify({ totalVotes, optionVoteCounts, optionPercentages }),
          'EX',
          3600
        );
        await redisClient.hset(`post:voters:${postId}`, userId, selectedOptionIndex);
      }
    } catch (e) {}

    // 3. Push vote payload to Redis Queue List for BullMQ Batch Ingestion
    const votePayload = {
      postId,
      userId,
      selectedOptionIndex,
      isCorrect,
      votedAt: new Date().toISOString(),
    };

    let pushedToRedis = false;
    try {
      if (redisClient.status === 'ready' || redisClient.status === 'connect') {
        await redisClient.rpush('mcqbd:pending_votes', JSON.stringify(votePayload));
        pushedToRedis = true;

        // Trigger BullMQ Vote Worker job
        await voteQueue.add('batchPersistVotes', {
          trigger: 'batch_drain',
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      // Redis queue fallback -> write to DB directly if Redis fails
    }

    // Safety Fallback: If Redis is offline, persist to DB directly
    if (!pushedToRedis) {
      const post = await Post.findById(postId);
      if (post) {
        const existingVote = post.voters.find((v) => v.userId.toString() === userId);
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
      }
    }

    // 4. Broadcast Realtime Socket Event
    socketService.emitPostVoteUpdated({
      postId,
      votersCount: totalVotes,
      optionVoteCounts,
      optionPercentages,
      voterUserId: userId,
    });

    return {
      isCorrect,
      correctOptionIndex,
      selectedOptionIndex,
      explanation,
      votersCount: totalVotes,
      optionVoteCounts,
      optionPercentages,
    };
  }

  /**
   * Like / Unlike an MCQ Post
   */
  static async likePost(postId: string, userId: string) {
    await PostModerationService.releaseExpired();
    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }
    if (!isPostVisible(post)) {
      throw new AppError(POST_UNAVAILABLE, 404);
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    const authorId = (post.author as any)?._id || post.author;
    const hasLiked = post.likes.some((id) => id.toString() === userId);

    if (hasLiked) {
      post.likes = post.likes.filter((id) => id.toString() !== userId);
      post.likesCount = Math.max(0, post.likesCount - 1);
      // Deduct 1 point from post author when post is unliked
      if (authorId && mongoose.Types.ObjectId.isValid(authorId.toString())) {
        const author = await User.findByIdAndUpdate(authorId, { $inc: { points: -1 } }, { new: true }).select('points');
        if (author) socketService.emitPointsUpdated(authorId.toString(), author.points);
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
        const author = await User.findByIdAndUpdate(authorId, { $inc: { points: 1 } }, { new: true }).select('points');
        if (author) socketService.emitPointsUpdated(authorId.toString(), author.points);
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

    if (!hasLiked) {
      // Trigger Push & DB Notification to Post Author if different user
      if (authorIdStr && authorIdStr !== userId) {
        const likerUser = await User.findById(userId).select('name username');
        const senderName = likerUser?.name || likerUser?.username || 'একজন শিক্ষার্থী';
        NotificationService.createAndDispatch({
          recipientId: authorIdStr,
          senderId: userId,
          title: 'নতুন লাইক রিয়্যাক্ট! ❤️',
          message: `${senderName} আপনার পোস্টে লাইক দিয়েছেন।`,
          type: 'post_like',
          postId: post._id.toString(),
        }).catch(() => {});
      }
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
    // A bookmark can always be removed, but a post that is out of sight cannot be added
    if (!hasSaved && !isPostVisible(post)) {
      throw new AppError(POST_UNAVAILABLE, 404);
    }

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
}
