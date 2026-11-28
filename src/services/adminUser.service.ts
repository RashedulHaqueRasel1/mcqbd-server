import mongoose from 'mongoose';
import { randomInt } from 'node:crypto';
import { User } from '../models/user.model.js';
import { Post } from '../models/post.model.js';
import { Batch } from '../models/batch.model.js';
import { TargetCategory } from '../models/targetCategory.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { ExamAttempt, ExamSet } from '../models/exam.model.js';
import { AppError } from '../utils/appError.js';
import { buildSetContext, ExamService, priceOf, toObjectId } from './exam.service.js';
import { activeCondition, RestrictionService } from './restriction.service.js';
import { UserRestriction } from '../models/restriction.model.js';

/** Everything the admin panel can see and change about one user */

const ROLES = ['student', 'admin', 'moderator'] as const;
const PRIVACY_KEYS = [
  'isPrivateAccount',
  'showOnLeaderboard',
  'showStats',
  'hideContactInfo',
  'showFollowList',
] as const;
const PAGE_SIZE = 20;

const SET_POPULATE = [
  { path: 'subjectId', select: 'name' },
  { path: 'chapterId', select: 'name' },
  { path: 'sourceId', select: 'name shortName type' },
];

const pageOf = (value: unknown) => Math.max(1, Math.floor(Number(value) || 1));

// ------------------------------------------------------------ user list
const SEARCH_FIELDS = ['name', 'username', 'mobile', 'email'] as const;
const SORT_FIELDS = ['name', 'username', 'email', 'mobile', 'points', 'streakDays', 'createdAt', 'updatedAt'] as const;
/**
 * Each account is in exactly one of these, checked in this order: deleted, banned (cannot log in),
 * restricted (some actions blocked), deactivated, active. `$ne` also matches older accounts.
 */
const statusFilters = async (): Promise<Record<string, Record<string, unknown>>> => {
  const { login, limited } = await RestrictionService.bannedUserIds();
  const free = { isDeleted: { $ne: true }, isActive: { $ne: false } };
  return {
    active: { ...free, isDeactivated: { $ne: true }, _id: { $nin: [...login, ...limited] } },
    banned: { isDeleted: { $ne: true }, $or: [{ isActive: false }, { _id: { $in: login } }] },
    restricted: { ...free, _id: { $in: limited } },
    deactivated: { ...free, isDeactivated: true, _id: { $nin: [...login, ...limited] } },
    deleted: { isDeleted: true },
  };
};

const textParam = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));

const numberParam = (value: unknown) => {
  const text = asciiDigits(textParam(value));
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : undefined;
};
const dateParam = (value: unknown) => {
  const date = new Date(textParam(value));
  return textParam(value) && !Number.isNaN(date.getTime()) ? date : undefined;
};
const range = (min: unknown, max: unknown) => ({
  ...(min !== undefined && { $gte: min }),
  ...(max !== undefined && { $lte: max }),
});

/** Every condition except the account status, so each status can be counted under the same filters */
const listFilter = (query: any) => {
  const and: Record<string, unknown>[] = [];

  const search = textParam(query.search).slice(0, 100);
  if (search) {
    const field = SEARCH_FIELDS.find((f) => f === query.searchIn);
    const fields = field ? [field] : SEARCH_FIELDS;
    // Phone numbers are stored with English digits and no spaces, however they are typed here
    const phone = asciiDigits(search).replace(/[\s-]/g, '') || search; // never an empty match-all pattern
    const or: Record<string, unknown>[] = fields.map((f) => ({
      [f]: new RegExp(escapeRegex(f === 'mobile' ? phone : search), 'i'),
    }));
    if (!field && /^[a-f0-9]{24}$/i.test(search)) or.push({ _id: new mongoose.Types.ObjectId(search) });
    and.push({ $or: or });
  }

  const role = ROLES.find((r) => r === query.role);
  if (role) and.push({ role });
  if (query.verified === 'true') and.push({ isVerified: { $ne: false } });
  if (query.verified === 'false') and.push({ isVerified: false });
  if (mongoose.isValidObjectId(query.categoryId)) and.push({ targetCategoryId: query.categoryId });
  if (mongoose.isValidObjectId(query.batchId)) and.push({ batchId: query.batchId });

  const points = range(numberParam(query.minPoints), numberParam(query.maxPoints));
  if (Object.keys(points).length) and.push({ points });
  const joined = range(dateParam(query.joinedFrom), dateParam(query.joinedTo));
  if (Object.keys(joined).length) and.push({ createdAt: joined });

  return and.length ? { $and: and } : {};
};

const describeSet = (set: any) => {
  if (!set) return { title: 'মুছে ফেলা সেট', parentTitle: '', category: '', setNo: 0 };
  const context = buildSetContext(set);
  return { title: context.title, parentTitle: context.parentTitle, category: set.category, setNo: set.setNo ?? 1 };
};

// Records saved by older versions lack some fields, and `.lean()` does not fill in schema defaults
const describeAttempt = (a: any) => {
  const correct = a.correct ?? 0;
  const wrong = a.wrong ?? 0;
  const total = a.total ?? a.answers?.length ?? correct + wrong;
  const markPerQuestion = a.examSet?.markPerQuestion ?? 1;
  const negativeMark = a.examSet?.negativeMark ?? 0.25;
  return {
    id: String(a._id),
    ...describeSet(a.examSet),
    correct,
    wrong,
    skipped: a.skipped ?? Math.max(0, total - correct - wrong),
    total,
    percentage: a.percentage ?? 0,
    obtainedMarks:
      a.obtainedMarks ?? Math.max(0, Number((correct * markPerQuestion - wrong * negativeMark).toFixed(2))),
    timeTakenSec: a.timeTakenSec ?? 0,
    createdAt: a.createdAt,
  };
};

const requireUser = async (id: unknown) => {
  const _id = toObjectId(id, 'user id');
  const user = await User.findById(_id).lean();
  if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);
  return user;
};

export class AdminUserService {
  static async listUsers(query: any) {
    const base = listFilter(query);
    const filters = await statusFilters();
    const status = filters[textParam(query.status)];
    const filter = status ? { $and: [base, status] } : base;

    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit) || 20)));
    const sortBy = SORT_FIELDS.find((f) => f === query.sortBy) ?? 'createdAt';
    const direction = query.order === 'asc' ? 1 : -1;

    const statusKeys = Object.keys(filters);
    const [total, all, ...perStatus] = await Promise.all([
      User.countDocuments(filter),
      User.countDocuments(base),
      ...statusKeys.map((key) => User.countDocuments({ $and: [base, filters[key]] })),
    ]);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(pageOf(query.page), totalPages);

    const users = await User.find(filter)
      .select('-pushToken -followers -following -savedPosts')
      .populate('targetCategoryId', 'name')
      .populate('batchId', 'title year')
      // "_id" keeps the order stable between pages when many users share a value
      .sort({ [sortBy]: direction, _id: direction })
      // Alphabetical order that ignores capital letters
      .collation({ locale: 'en', strength: 2 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    // What each user on this page is blocked from
    const bans = await UserRestriction.find({ user: { $in: users.map((u) => u._id) }, ...activeCondition() })
      .select('user types')
      .lean();

    return {
      users: users.map((u) => ({
        ...u,
        restrictedFrom: [...new Set(bans.filter((b) => String(b.user) === String(u._id)).flatMap((b) => b.types))],
      })),
      pagination: { total, page, limit, totalPages },
      counts: { all, ...Object.fromEntries(statusKeys.map((key, i) => [key, perStatus[i]])) },
    };
  }

  /** Looked up by username (with or without @) or by id; deleted accounts are included */
  static async getProfile(usernameOrId: string) {
    const input = String(usernameOrId || '').trim().toLowerCase();
    if (!input) throw new AppError('ইউজার পাওয়া যায়নি', 404);
    const byName = { username: input.startsWith('@') ? input : `@${input}` };

    const user: any = await User.findOne(
      mongoose.isValidObjectId(input) ? { $or: [{ _id: input }, byName] } : byName
    )
      .select('+unlockedSets +passwordIsTemporary +tempPasswordUsedAt')
      .populate('targetCategoryId', 'name')
      .populate('batchId', 'title year')
      .lean();
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);

    const userId = user._id as mongoose.Types.ObjectId;
    const [attempts, postsCount, pointTotals] = await Promise.all([
      ExamAttempt.aggregate<{ count: number; average: number }>([
        { $match: { user: userId } },
        { $group: { _id: null, count: { $sum: 1 }, average: { $avg: '$percentage' } } },
      ]),
      Post.countDocuments({ author: userId, isDeleted: { $ne: true } }),
      PointTransaction.aggregate<{ _id: 'earn' | 'deduct'; total: number }>([
        { $match: { user: userId } },
        { $group: { _id: '$type', total: { $sum: '$amount' } } },
      ]),
    ]);
    const totalOf = (type: 'earn' | 'deduct') =>
      Number(Math.abs(pointTotals.find((t) => t._id === type)?.total ?? 0).toFixed(2));

    const { password, pushToken, followers, following, savedPosts, unlockedSets, ...profile } = user;

    return {
      ...profile,
      // Same values as the schema defaults, for accounts saved before these fields existed
      role: profile.role ?? 'student',
      points: profile.points ?? 0,
      isActive: profile.isActive ?? true,
      isVerified: profile.isVerified ?? true,
      hasPushToken: Boolean(pushToken),
      restrictions: await RestrictionService.activeFor(String(userId)),
      stats: {
        examsTaken: attempts[0]?.count ?? 0,
        averageScore: Math.round(attempts[0]?.average ?? 0),
        posts: postsCount,
        followers: followers?.length ?? 0,
        following: following?.length ?? 0,
        savedPosts: savedPosts?.length ?? 0,
        unlockedSets: unlockedSets?.length ?? 0,
        pointsEarned: totalOf('earn'),
        pointsSpent: totalOf('deduct'),
      },
    };
  }

  /** Changes any account detail except points (those need a reason) and the password */
  static async updateUser(adminId: string, userId: unknown, body: any) {
    const user = await requireUser(userId);
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    const text = (key: string) => (typeof body?.[key] === 'string' ? (body[key] as string).trim() : undefined);

    const name = text('name');
    if (name !== undefined) {
      if (!name || name.length > 100) throw new AppError('নাম ১ থেকে ১০০ অক্ষরের মধ্যে দিন', 400);
      set.name = name;
    }
    const bio = text('bio');
    if (bio !== undefined) {
      if (bio.length > 500) throw new AppError('বায়ো ৫০০ অক্ষরের মধ্যে দিন', 400);
      set.bio = bio;
    }
    const avatarUrl = text('avatarUrl');
    if (avatarUrl !== undefined && avatarUrl !== user.avatarUrl) {
      if (!/^https?:\/\/\S+$/i.test(avatarUrl) || avatarUrl.length > 2000) {
        throw new AppError('ছবির সঠিক লিংক (http/https) দিন', 400);
      }
      set.avatarUrl = avatarUrl;
    }

    // Login identifiers: validated only when changed, so older accounts can still be edited
    let username = text('username')?.toLowerCase();
    if (username !== undefined) {
      if (!username.startsWith('@')) username = `@${username}`;
      if (username !== user.username) {
        if (!/^@[a-z0-9_.-]{3,30}$/.test(username)) {
          throw new AppError('ইউজারনেমে ৩–৩০টি ইংরেজি ছোট হাতের অক্ষর, সংখ্যা, _ . - দেওয়া যাবে', 400);
        }
        set.username = username;
      }
    }
    const mobile = text('mobile');
    if (mobile !== undefined && mobile !== user.mobile) {
      if (!/^\+?\d{6,15}$/.test(mobile)) throw new AppError('সঠিক মোবাইল নম্বর দিন', 400);
      set.mobile = mobile;
    }
    const email = text('email')?.toLowerCase();
    if (email !== undefined && email !== user.email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('সঠিক ইমেইল দিন', 400);
      set.email = email;
    }
    for (const [field, label] of [['username', 'ইউজারনেম'], ['mobile', 'মোবাইল নম্বর'], ['email', 'ইমেইল']]) {
      if (set[field] && (await User.exists({ [field]: set[field], _id: { $ne: user._id } }))) {
        throw new AppError(`এই ${label} অন্য একটি অ্যাকাউন্টে ব্যবহৃত হচ্ছে`, 400);
      }
    }

    if (body?.targetCategoryId !== undefined) {
      if (!body.targetCategoryId) unset.targetCategoryId = 1;
      else {
        const id = toObjectId(body.targetCategoryId, 'category id');
        if (!(await TargetCategory.exists({ _id: id }))) throw new AppError('ক্যাটাগরি পাওয়া যায়নি', 400);
        set.targetCategoryId = id;
      }
    }
    if (body?.batchId !== undefined) {
      if (!body.batchId) {
        unset.batchId = 1;
        set.batch = '';
      } else {
        const batch = await Batch.findById(toObjectId(body.batchId, 'batch id')).select('title').lean();
        if (!batch) throw new AppError('ব্যাচ পাওয়া যায়নি', 400);
        set.batchId = batch._id;
        set.batch = batch.title;
      }
    }

    if (body?.streakDays !== undefined) {
      const streak = Number(body.streakDays);
      if (!Number.isInteger(streak) || streak < 0) throw new AppError('স্ট্রিক ০ বা তার বেশি পূর্ণ সংখ্যা দিন', 400);
      set.streakDays = streak;
    }

    if (body?.role !== undefined) {
      if (!ROLES.includes(body.role)) throw new AppError('ভূমিকা সঠিক নয়', 400);
      set.role = body.role;
    }
    for (const flag of ['isVerified', 'isActive', 'isDeactivated', 'isDeleted'] as const) {
      if (typeof body?.[flag] === 'boolean') set[flag] = body[flag];
    }
    // Deactivated by an admin: the student cannot undo it by logging in
    if (typeof body?.isDeactivated === 'boolean') set.selfDeactivatedAt = null;
    for (const key of PRIVACY_KEYS) {
      const value = body?.privacySettings?.[key];
      if (typeof value === 'boolean') set[`privacySettings.${key}`] = value;
    }

    // An admin must not be able to lock themselves out
    if (String(user._id) === adminId) {
      const locksOut =
        (set.role !== undefined && set.role !== 'admin') ||
        set.isActive === false ||
        set.isDeactivated === true ||
        set.isDeleted === true;
      if (locksOut) throw new AppError('নিজের অ্যাকাউন্টের ভূমিকা বদলানো, ব্যান বা মুছে ফেলা যাবে না', 400);
    }

    if (Object.keys(set).length || Object.keys(unset).length) {
      await User.updateOne({ _id: user._id }, { $set: set, $unset: unset }, { runValidators: true });
    }
    return this.getProfile(String(user._id));
  }

  /**
   * Replaces the password with a random 8-digit code that opens the account once.
   * The code is returned here and nowhere else: only its hash is stored.
   */
  static async issueOneTimePassword(adminId: string, userId: unknown) {
    const _id = toObjectId(userId, 'user id');
    // The admin would be locked out after one login
    if (String(_id) === adminId) throw new AppError('নিজের অ্যাকাউন্টের জন্য ওয়ান-টাইম কোড তৈরি করা যাবে না', 400);
    const user = await User.findById(_id).select('+password +passwordIsTemporary +tempPasswordUsedAt');
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);
    const password = String(randomInt(0, 100_000_000)).padStart(8, '0');
    user.password = password; // hashed by the model before saving
    user.passwordIsTemporary = true;
    user.tempPasswordUsedAt = null;
    await user.save({ validateModifiedOnly: true });
    return { password };
  }

  static async getAttempts(userId: unknown, pageParam: unknown) {
    const user = await requireUser(userId);
    const page = pageOf(pageParam);
    const [attempts, total] = await Promise.all([
      ExamAttempt.find({ user: user._id })
        .sort({ createdAt: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .populate({ path: 'examSet', populate: SET_POPULATE })
        .lean(),
      ExamAttempt.countDocuments({ user: user._id }),
    ]);
    return {
      page,
      total,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      items: attempts.map(describeAttempt),
    };
  }

  /** One exam with every question, the student's answer and the right one */
  static async getAttemptDetail(userId: unknown, attemptId: unknown) {
    const user = await requireUser(userId);
    return ExamService.getAttempt(attemptId, String(user._id));
  }

  // ------------------------------------------------------------ unlocked sets
  static async getUnlockedSets(userId: unknown) {
    const _id = toObjectId(userId, 'user id');
    const user = await User.findById(_id).select('+unlockedSets').lean();
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);
    const ids = user.unlockedSets ?? [];
    const [sets, payments] = await Promise.all([
      ExamSet.find({ _id: { $in: ids } }).populate(SET_POPULATE).lean(),
      PointTransaction.find({ user: _id, type: 'deduct', referenceId: { $in: ids.map(String) } })
        .sort({ createdAt: 1 })
        .lean(),
    ]);
    const byId = new Map(sets.map((s) => [String(s._id), s]));
    const paid = new Map(payments.map((p) => [p.referenceId, p]));

    // Newest unlock first
    return [...ids].reverse().map((id) => {
      const set = byId.get(String(id));
      const payment = paid.get(String(id));
      return {
        setId: String(id),
        ...describeSet(set),
        unlockPrice: set ? priceOf(set) : 0,
        paidPoints: payment ? Math.abs(payment.amount) : null,
        unlockedAt: payment?.createdAt ?? null,
      };
    });
  }

  /** Opens a set for a user without charging points */
  static async grantSet(userId: unknown, setId: unknown) {
    const user = await requireUser(userId);
    const oid = toObjectId(setId, 'set id');
    if (!(await ExamSet.exists({ _id: oid }))) throw new AppError('সেট পাওয়া যায়নি', 404);
    await User.updateOne({ _id: user._id }, { $addToSet: { unlockedSets: oid } });
    return this.getUnlockedSets(String(user._id));
  }

  /** Locks a set again. Points are not refunded automatically. */
  static async revokeSet(userId: unknown, setId: unknown) {
    const user = await requireUser(userId);
    await User.updateOne({ _id: user._id }, { $pull: { unlockedSets: toObjectId(setId, 'set id') } });
    return this.getUnlockedSets(String(user._id));
  }

  // ------------------------------------------------------------ posts
  static async getPosts(userId: unknown, pageParam: unknown) {
    const user = await requireUser(userId);
    const page = pageOf(pageParam);
    const [posts, total] = await Promise.all([
      Post.find({ author: user._id })
        .sort({ createdAt: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .select('question options correctOptionIndex subject status isDeleted likesCount commentsCount createdAt')
        .lean(),
      Post.countDocuments({ author: user._id }),
    ]);
    const items = posts.map((p) => ({
      ...p,
      options: p.options ?? [],
      subject: p.subject ?? '',
      status: p.status ?? 'approved',
      likesCount: p.likesCount ?? 0,
      commentsCount: p.commentsCount ?? 0,
    }));
    return { page, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)), items };
  }
}
