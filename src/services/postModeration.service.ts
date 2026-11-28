import mongoose from 'mongoose';
import { Post } from '../models/post.model.js';
import { Comment } from '../models/comment.model.js';
import { Report } from '../models/report.model.js';
import { User } from '../models/user.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { redisClient } from '../config/redis.config.js';
import { socketService } from '../socket/socket.service.js';
import { sendPostSuspendedEmail } from '../utils/email.util.js';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';
import { NotificationService } from './notification.service.js';
import { formatUntil } from './restriction.service.js';

/** Everything an admin sees and does about community posts and their comments */

const SUSPEND_PENALTY = 10;
const MAX_MINUTES = 5 * 365 * 24 * 60;
const PAGE_SIZE = 20;
const RELEASE_EVERY_MS = 15_000;

/** Posts students may see and act on */
export const visiblePosts = () => ({ status: 'approved', isDeleted: { $ne: true }, isHidden: { $ne: true } });

export const isPostVisible = (post: { status?: string; isDeleted?: boolean; isHidden?: boolean }) =>
  (post.status ?? 'approved') === 'approved' && !post.isDeleted && !post.isHidden;

export const POST_UNAVAILABLE = 'এই পোস্টটি আর দেখা যাচ্ছে না';

/** Comments students can see: not hidden, and not a reply under a hidden comment */
export const countVisibleComments = async (postId: unknown): Promise<number> => {
  const hidden = await Comment.find({ postId, isHidden: true }).distinct('_id');
  return Comment.countDocuments({ postId, isHidden: { $ne: true }, parentCommentId: { $nin: hidden } });
};

const objectId = (value: unknown, label: string) => {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) throw new AppError(`Invalid ${label}`, 400);
  return new mongoose.Types.ObjectId(value);
};

const textParam = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const requiredReason = (value: unknown) => {
  const reason = textParam(value);
  if (!reason) throw new AppError('কারণ লিখতে হবে', 400);
  if (reason.length > 500) throw new AppError('কারণ ৫০০ অক্ষরের মধ্যে লিখুন', 400);
  return reason;
};

const shortQuestion = (question: string) => (question.length > 80 ? `${question.slice(0, 80)}...` : question);

/** null when the account no longer exists */
const person = (u: any) =>
  u?.name ? { id: String(u._id), name: u.name, username: u.username, avatarUrl: u.avatarUrl ?? '' } : null;

const stateOf = (post: { status?: string; isHidden?: boolean }) =>
  post.isHidden ? 'hidden' : (post.status ?? 'approved') === 'approved' ? 'live' : post.status!;

const STATUS_FILTERS: Record<string, Record<string, unknown>> = {
  live: { status: 'approved', isHidden: { $ne: true } },
  suspended: { status: 'suspended', isHidden: { $ne: true } },
  hidden: { isHidden: true },
  pending: { status: 'pending', isHidden: { $ne: true } },
  rejected: { status: 'rejected', isHidden: { $ne: true } },
};

/** The vote check caches post details; a hidden or suspended post must be looked up again */
const forgetCachedPost = async (postId: string) => {
  try {
    if (redisClient.status === 'ready' || redisClient.status === 'connect') {
      await redisClient.del(`post:info:${postId}`);
    }
  } catch (err) {
    logger.warn({ err, postId }, 'Could not clear the cached post');
  }
};

/** Tells the person affected; the moderation stands even if telling them fails */
const tell = async (userId: unknown, title: string, message: string) => {
  try {
    await NotificationService.createAndDispatch({ recipientId: String(userId), title, message, type: 'notice' });
  } catch (err) {
    logger.error({ err, userId }, 'Moderation notification failed');
  }
};

let releasedAt = 0;

export class PostModerationService {
  /** Brings back posts whose suspension has run out */
  static async releaseExpired(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - releasedAt < RELEASE_EVERY_MS) return;
    releasedAt = now;
    const at = new Date(now);
    await Post.updateMany(
      { status: 'suspended', suspendedUntil: { $ne: null, $lte: at } },
      {
        $set: { status: 'approved', suspendedUntil: null, suspensionReason: '' },
        $push: { moderationLog: { action: 'auto_restore', at } },
      }
    );
  }

  static async list(query: any) {
    await this.releaseExpired(true);
    const base: Record<string, unknown> = { isDeleted: { $ne: true } };

    const search = textParam(query?.search).slice(0, 100);
    if (search) {
      const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const authors = await User.find({ $or: [{ name: pattern }, { username: pattern }, { mobile: pattern }] })
        .select('_id')
        .limit(200)
        .lean();
      base.$or = [{ question: pattern }, { subject: pattern }, { author: { $in: authors.map((a) => a._id) } }];
    }

    const status = STATUS_FILTERS[textParam(query?.status)];
    const filter = status ? { $and: [base, status] } : base;
    const keys = Object.keys(STATUS_FILTERS);
    const [total, all, ...perStatus] = await Promise.all([
      Post.countDocuments(filter),
      Post.countDocuments(base),
      ...keys.map((key) => Post.countDocuments({ $and: [base, STATUS_FILTERS[key]] })),
    ]);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(totalPages, Math.max(1, Math.floor(Number(query?.page) || 1)));

    const posts: any[] = await Post.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .populate('author', 'name username avatarUrl')
      .lean();
    const ids = posts.map((p) => p._id);
    const [comments, reports] = await Promise.all([
      Comment.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([
        { $match: { postId: { $in: ids } } },
        { $group: { _id: '$postId', n: { $sum: 1 } } },
      ]),
      Report.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([
        { $match: { postId: { $in: ids }, status: 'pending' } },
        { $group: { _id: '$postId', n: { $sum: 1 } } },
      ]),
    ]);
    const countIn = (rows: { _id: mongoose.Types.ObjectId; n: number }[], id: unknown) =>
      rows.find((r) => String(r._id) === String(id))?.n ?? 0;

    return {
      items: posts.map((p) => ({
        id: String(p._id),
        question: p.question,
        subject: p.subject ?? '',
        state: stateOf(p),
        suspendedUntil: p.suspendedUntil ?? null,
        author: person(p.author),
        likesCount: p.likes?.length ?? 0,
        commentsCount: countIn(comments, p._id),
        votesCount: p.voters?.length ?? 0,
        pendingReports: countIn(reports, p._id),
        createdAt: p.createdAt,
      })),
      page,
      total,
      totalPages,
      counts: { all, ...Object.fromEntries(keys.map((key, i) => [key, perStatus[i]])) },
    };
  }

  /** Who liked a post, and every comment on it with the replies under the comment they answer */
  static async engagement(postId: unknown) {
    const _id = objectId(postId, 'post id');
    const [post, comments] = await Promise.all([
      Post.findById(_id).select('likes').populate('likes', 'name username avatarUrl').lean(),
      Comment.find({ postId: _id })
        .select('+hiddenReason')
        .sort({ createdAt: 1 })
        .populate('author', 'name username avatarUrl')
        .lean(),
    ]);
    if (!post) throw new AppError('পোস্ট পাওয়া যায়নি', 404);

    const byId = new Map(comments.map((c) => [String(c._id), c]));
    // A reply to a reply is listed under the first comment of that thread
    const rootOf = (comment: (typeof comments)[number]) => {
      const seen = new Set<string>();
      let current = comment;
      while (current.parentCommentId && !seen.has(String(current._id))) {
        seen.add(String(current._id));
        const parent = byId.get(String(current.parentCommentId));
        if (!parent) break;
        current = parent;
      }
      return String(current._id);
    };
    const describe = (c: any) => ({
      id: String(c._id),
      author: person(c.author),
      text: c.text,
      replyToUser: c.replyToUser ?? '',
      likesCount: c.likesCount ?? 0,
      dislikesCount: c.dislikesCount ?? 0,
      isHidden: Boolean(c.isHidden),
      hiddenReason: c.hiddenReason ?? '',
      createdAt: c.createdAt,
    });

    return {
      likes: (post.likes ?? []).map(person).filter(Boolean),
      commentsTotal: comments.length,
      comments: comments
        .filter((c) => rootOf(c) === String(c._id))
        .map((root) => ({
          ...describe(root),
          replies: comments.filter((c) => c !== root && rootOf(c) === String(root._id)).map(describe),
        })),
    };
  }

  /** One post with everything that has happened to it */
  static async detail(postId: unknown) {
    const _id = objectId(postId, 'post id');
    await this.releaseExpired(true);
    const post: any = await Post.findById(_id)
      .select('+hiddenReason +moderationLog')
      .populate('author', 'name username avatarUrl mobile points')
      .populate('voters.userId', 'name username avatarUrl')
      .populate('moderationLog.by', 'name')
      .lean();
    if (!post) throw new AppError('পোস্ট পাওয়া যায়নি', 404);

    const [engagement, reports] = await Promise.all([
      this.engagement(String(_id)),
      Report.find({ postId: _id }).sort({ createdAt: -1 }).populate('reporterId', 'name username avatarUrl').lean(),
    ]);
    const voters: any[] = post.voters ?? [];

    return {
      post: {
        id: String(post._id),
        question: post.question,
        options: post.options ?? [],
        correctOptionIndex: post.correctOptionIndex,
        explanation: post.explanation ?? '',
        subject: post.subject ?? '',
        difficulty: post.difficulty ?? 'medium',
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        state: stateOf(post),
        status: post.status ?? 'approved',
        isHidden: Boolean(post.isHidden),
        hiddenReason: post.hiddenReason ?? '',
        suspensionReason: post.suspensionReason ?? '',
        suspendedUntil: post.suspendedUntil ?? null,
        isDeleted: Boolean(post.isDeleted),
        savesCount: post.saves?.length ?? 0,
      },
      author: post.author?.name
        ? { ...person(post.author)!, mobile: post.author.mobile, points: post.author.points ?? 0 }
        : null,
      ...engagement,
      votes: {
        total: voters.length,
        counts: [0, 1, 2, 3].map((i) => voters.filter((v) => v.selectedOptionIndex === i).length),
        voters: voters.map((v) => ({
          person: person(v.userId),
          option: v.selectedOptionIndex,
          isCorrect: Boolean(v.isCorrect),
          votedAt: v.votedAt,
        })),
      },
      reports: reports.map((r: any) => ({
        id: String(r._id),
        reporter: person(r.reporterId),
        reason: r.reason,
        description: r.description ?? '',
        status: r.status,
        createdAt: r.createdAt,
      })),
      history: [...(post.moderationLog ?? [])].reverse().map((h: any) => ({
        action: h.action,
        reason: h.reason ?? '',
        until: h.until ?? null,
        at: h.at,
        by: h.by?.name ?? '',
      })),
    };
  }

  /**
   * Takes a post off the feed for a length of time, or until lifted.
   * The author is told why; the point penalty and the email can be switched off.
   */
  static async suspend(adminId: string, postId: unknown, body: any) {
    const _id = objectId(postId, 'post id');
    const reason = requiredReason(body?.reason);
    let until: Date | null = null;
    if (body?.durationMinutes !== undefined && body.durationMinutes !== null) {
      const minutes = Number(body.durationMinutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
        throw new AppError('স্থগিতের সময় সঠিক নয়', 400);
      }
      until = new Date(Date.now() + minutes * 60_000);
    }

    // The earlier state tells whether this is a new suspension or a change to a running one
    const before: any = await Post.findOneAndUpdate(
      { _id, isDeleted: { $ne: true } },
      {
        $set: { status: 'suspended', suspensionReason: reason, suspendedUntil: until },
        $push: { moderationLog: { action: 'suspend', reason, until, at: new Date(), by: adminId } },
      }
    )
      .populate('author', 'name email')
      .lean();
    if (!before) throw new AppError('পোস্ট পাওয়া যায়নি', 404);
    await forgetCachedPost(String(_id));

    const author = before.author;
    if (author?._id) {
      const penalised = body?.deductPoints !== false && before.status !== 'suspended';
      if (penalised) {
        const updated = await User.findByIdAndUpdate(
          author._id,
          { $inc: { points: -SUSPEND_PENALTY } },
          { new: true }
        )
          .select('points')
          .lean();
        await PointTransaction.create({
          user: author._id,
          title: 'স্প্যাম বা নিয়মভঙ্গ পেনাল্টি',
          category: 'অ্যাডমিন পেনাল্টি',
          amount: -SUSPEND_PENALTY,
          type: 'deduct',
          description: `নিয়মভঙ্গ বা স্প্যামের কারণে ১০ পয়েন্ট কর্তন করা হয়েছে। কারণ: ${reason}`,
          referenceId: `PENALTY-${String(_id).substring(0, 6)}`,
          iconName: 'warning-outline',
        });
        if (updated) socketService.emitPointsUpdated(String(author._id), updated.points);
      }
      await tell(
        author._id,
        'আপনার পোস্ট স্থগিত করা হয়েছে ⚠️',
        `"${shortQuestion(before.question)}"\nকারণ: ${reason}\nমেয়াদ: ${formatUntil(until)}${
          penalised ? '\n১০ পয়েন্ট কাটা হয়েছে।' : ''
        }`
      );
      if (body?.sendEmail !== false && author.email) {
        // The admin does not wait for the mail server
        sendPostSuspendedEmail(author.email, author.name || 'MCQ BD User', before.question, reason).catch((err) =>
          logger.error({ err, postId: String(_id) }, 'Suspension email failed')
        );
      }
    }
    return this.detail(String(_id));
  }

  /** Ends a suspension early */
  static async restore(adminId: string, postId: unknown) {
    const _id = objectId(postId, 'post id');
    const post = await Post.findOneAndUpdate(
      { _id, status: 'suspended' },
      {
        $set: { status: 'approved', suspensionReason: '', suspendedUntil: null },
        $push: { moderationLog: { action: 'restore', at: new Date(), by: adminId } },
      }
    ).lean();
    if (!post) throw new AppError('পোস্টটি স্থগিত অবস্থায় নেই', 404);
    await forgetCachedPost(String(_id));
    await tell(
      post.author,
      'আপনার পোস্টের স্থগিতাদেশ তুলে নেওয়া হয়েছে ✅',
      `"${shortQuestion(post.question)}" আবার ফিডে দেখা যাবে।`
    );
    return this.detail(String(_id));
  }

  static async setPostHidden(adminId: string, postId: unknown, body: any) {
    const _id = objectId(postId, 'post id');
    if (typeof body?.hidden !== 'boolean') throw new AppError('লুকাবেন নাকি দেখাবেন তা ঠিক করুন', 400);
    const hidden: boolean = body.hidden;
    const reason = hidden ? requiredReason(body.reason) : '';
    const post = await Post.findOneAndUpdate(
      { _id, isDeleted: { $ne: true }, isHidden: hidden ? { $ne: true } : true },
      {
        $set: { isHidden: hidden, hiddenReason: reason },
        $push: { moderationLog: { action: hidden ? 'hide' : 'unhide', reason, at: new Date(), by: adminId } },
      }
    ).lean();
    if (!post) {
      throw new AppError(hidden ? 'পোস্টটি পাওয়া যায়নি বা আগে থেকেই লুকানো' : 'পোস্টটি লুকানো অবস্থায় নেই', 404);
    }
    await forgetCachedPost(String(_id));
    await tell(
      post.author,
      hidden ? 'আপনার পোস্ট লুকিয়ে রাখা হয়েছে' : 'আপনার পোস্ট আবার দেখানো হচ্ছে ✅',
      hidden
        ? `"${shortQuestion(post.question)}"\nকারণ: ${reason}`
        : post.status === 'suspended'
          ? `"${shortQuestion(post.question)}" আর লুকানো নেই, তবে স্থগিতাদেশ এখনো চালু আছে।`
          : `"${shortQuestion(post.question)}" আবার ফিডে দেখা যাবে।`
    );
    return this.detail(String(_id));
  }

  static async setCommentHidden(adminId: string, commentId: unknown, body: any) {
    const _id = objectId(commentId, 'comment id');
    if (typeof body?.hidden !== 'boolean') throw new AppError('লুকাবেন নাকি দেখাবেন তা ঠিক করুন', 400);
    const hidden: boolean = body.hidden;
    const reason = hidden ? requiredReason(body.reason) : '';
    const comment = await Comment.findOneAndUpdate(
      { _id, isHidden: hidden ? { $ne: true } : true },
      { $set: { isHidden: hidden, hiddenReason: reason } },
      // Hiding is not an edit by the author, so the comment's own times stay as they were
      { timestamps: false }
    ).lean();
    if (!comment) {
      throw new AppError(hidden ? 'মন্তব্যটি পাওয়া যায়নি বা আগে থেকেই লুকানো' : 'মন্তব্যটি লুকানো অবস্থায় নেই', 404);
    }

    const postId = String(comment.postId);
    const commentsCount = await countVisibleComments(comment.postId);
    await Post.updateOne({ _id: comment.postId }, { $set: { commentsCount } }, { timestamps: false });
    if (hidden) {
      // Open apps drop it at once
      socketService.emitCommentDeleted({ postId, commentId: String(_id), commentsCount });
    } else {
      socketService.emitCommentRestored({ postId, commentsCount });
    }
    await tell(
      comment.author,
      hidden ? 'আপনার মন্তব্য লুকিয়ে রাখা হয়েছে ⚠️' : 'আপনার মন্তব্য আবার দেখানো হচ্ছে ✅',
      hidden ? `"${shortQuestion(comment.text)}"\nকারণ: ${reason}` : `"${shortQuestion(comment.text)}"`
    );
    return this.engagement(postId);
  }
}
