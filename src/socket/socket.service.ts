import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { verifyAccessToken } from '../utils/jwt.util.js';
import { logger } from '../utils/logger.js';

class SocketService {
  private io: Server | null = null;

  public init(httpServer: HttpServer): Server {
    this.io = new Server(httpServer, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST'],
      },
      pingTimeout: 30000,
      pingInterval: 10000,
    });

    this.io.use((socket: Socket, next) => {
      try {
        const token =
          socket.handshake.auth?.token ||
          socket.handshake.headers?.authorization?.replace('Bearer ', '') ||
          socket.handshake.query?.token;

        if (token && typeof token === 'string') {
          const decoded = verifyAccessToken(token);
          if (decoded && decoded.userId) {
            (socket as any).userId = decoded.userId;
          }
        }
      } catch (err) {
        // Allow unauthenticated connection for public feed events
      }
      next();
    });

    this.io.on('connection', (socket: Socket) => {
      const userId = (socket as any).userId;
      if (userId) {
        logger.info(`🔌 Socket Client Connected: ${socket.id} (User: ${userId})`);
        socket.join(`user_${userId}`);
      } else {
        logger.info(`🔌 Socket Client Connected: ${socket.id} (Anonymous)`);
      }

      // Join post room for real-time post detail updates
      socket.on('join_post', (postId: string) => {
        if (postId) {
          socket.join(`post_${postId}`);
        }
      });

      socket.on('leave_post', (postId: string) => {
        if (postId) {
          socket.leave(`post_${postId}`);
        }
      });

      socket.on('disconnect', (reason) => {
        logger.info(`🔌 Socket Client Disconnected: ${socket.id} (${reason})`);
      });
    });

    logger.info('⚡ Socket.io Service initialized successfully');
    return this.io;
  }

  public getIO(): Server {
    if (!this.io) {
      throw new Error('Socket.io Service is not initialized!');
    }
    return this.io;
  }

  // --- Broadcast Event Emitters ---

  /**
   * Broadcast post like update to all connected clients & specific rooms
   */
  public emitPostLikeUpdated(data: {
    postId: string;
    likesCount: number;
    likedByUserId: string;
    authorId: string;
    isLiked: boolean;
    authorTotalLikes?: number;
  }) {
    if (!this.io) return;
    // Broadcast to everyone so feed cards update live
    this.io.emit('post:like_updated', data);

    // Also send directly to post author's room if different user
    if (data.authorId) {
      this.io.to(`user_${data.authorId}`).emit('user:likes_received_updated', {
        authorId: data.authorId,
        authorTotalLikes: data.authorTotalLikes,
        postId: data.postId,
      });
    }
  }

  /**
   * Broadcast follow/unfollow update to target user & follower
   */
  public emitUserFollowUpdated(data: {
    targetUserId: string;
    followerUserId: string;
    isFollowing: boolean;
    targetFollowersCount: number;
    followerFollowingCount: number;
  }) {
    if (!this.io) return;

    // Send to target user room (updates their followers count)
    this.io.to(`user_${data.targetUserId}`).emit('user:follow_updated', {
      ...data,
      forUser: data.targetUserId,
    });

    // Send to follower user room (updates their following count)
    this.io.to(`user_${data.followerUserId}`).emit('user:follow_updated', {
      ...data,
      forUser: data.followerUserId,
    });

    // Global emit for public user profile screens
    this.io.emit('user:public_follow_changed', data);
  }

  /**
   * Broadcast new comment on post
   */
  public emitCommentCreated(data: {
    postId: string;
    comment: any;
    commentsCount: number;
  }) {
    if (!this.io) return;
    this.io.emit('post:comment_updated', data);
    this.io.to(`post_${data.postId}`).emit('comment:new', data);
  }

  /**
   * Broadcast updated comment
   */
  public emitCommentUpdated(data: {
    postId: string;
    commentId: string;
    text: string;
  }) {
    if (!this.io) return;
    this.io.emit('comment:updated', data);
  }

  /**
   * Broadcast deleted comment
   */
  public emitCommentDeleted(data: {
    postId: string;
    commentId: string;
    commentsCount: number;
  }) {
    if (!this.io) return;
    this.io.emit('comment:deleted', data);
    this.io.emit('post:comment_updated', { postId: data.postId, commentsCount: data.commentsCount });
  }

  /** Tells every open app that an admin changed something shown on the home screen */
  public emitContentUpdated(area: 'exams' | 'banners') {
    if (!this.io) return;
    this.io.emit('content:updated', { area });
  }

  /** A hidden comment is visible again */
  public emitCommentRestored(data: { postId: string; commentsCount: number }) {
    if (!this.io) return;
    this.io.emit('post:comment_updated', data);
  }

  /**
   * Broadcast comment like updated
   */
  public emitCommentLikeUpdated(data: {
    postId: string;
    commentId: string;
    likesCount: number;
    dislikesCount?: number;
    userId: string;
    liked: boolean;
    disliked?: boolean;
  }) {
    if (!this.io) return;
    this.io.emit('comment:like_updated', data);
  }

  /**
   * Broadcast new post created
   */
  /** Tells one user's open app that their bans changed */
  public emitRestrictionsUpdated(userId: string) {
    if (!this.io) return;
    this.io.to(`user_${userId}`).emit('user:restrictions_updated', {});
  }

  /** Tells one user's open app that their balance changed */
  public emitPointsUpdated(userId: string, points: number) {
    if (!this.io) return;
    this.io.to(`user_${userId}`).emit('user:points_updated', { points });
  }

  /** Puts a new notification into one user's open app */
  public emitNotification(notification: {
    id: string;
    recipientId: string;
    title: string;
    message: string;
    type: string;
    postId?: string;
    createdAt: Date;
  }) {
    if (!this.io) return;
    this.io.to(`user_${notification.recipientId}`).emit('notification:new', notification);
  }

  public emitPostCreated(post: any) {
    if (!this.io) return;
    this.io.emit('post:created', post);
  }

  /**
   * Broadcast real-time MCQ vote update (option percentages & counts)
   */
  public emitPostVoteUpdated(data: {
    postId: string;
    votersCount: number;
    optionVoteCounts: [number, number, number, number];
    optionPercentages: [number, number, number, number];
    voterUserId: string;
  }) {
    if (!this.io) return;
    this.io.emit('post:vote_updated', data);
    this.io.to(`post_${data.postId}`).emit('post:vote_updated', data);
  }
}

export const socketService = new SocketService();
