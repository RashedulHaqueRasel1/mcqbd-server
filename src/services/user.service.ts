import mongoose from 'mongoose';
import { User, IUser, IPrivacySettings } from '../models/user.model.js';
import { Post } from '../models/post.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { ExamAttempt } from '../models/exam.model.js';
import { TargetCategory } from '../models/targetCategory.model.js';
import { AppError } from '../utils/appError.js';
import { rankLeaderboard } from '../utils/leaderboardRank.js';
import { logger } from '../utils/logger.js';
import { NotificationService } from './notification.service.js';
import { socketService } from '../socket/socket.service.js';

interface LeaderboardPeriod {
  since: Date;
  fullAccuracyTests: number;
}

/** "daily" starts at midnight in Bangladesh, "weekly" covers the last seven days; anything else is all time */
const leaderboardPeriod = (timeframe?: string): LeaderboardPeriod | undefined => {
  const DAY = 86_400_000;
  const DHAKA = 6 * 3_600_000;
  const today = Math.floor((Date.now() + DHAKA) / DAY) * DAY - DHAKA;
  if (timeframe === 'daily') return { since: new Date(today), fullAccuracyTests: 3 };
  if (timeframe === 'weekly') return { since: new Date(today - 6 * DAY), fullAccuracyTests: 5 };
  return undefined;
};

export class UserService {
  /**
   * Update User Push Token for FCM / Push Notifications
   */
  static async updatePushToken(userId: string, pushToken: string): Promise<void> {
    if (typeof pushToken !== 'string') return;
    const token = pushToken.trim();
    // One phone belongs to whoever signed in on it last, so earlier accounts stop reaching it
    if (token) await User.updateMany({ _id: { $ne: userId }, pushToken: token }, { pushToken: '' });
    // An empty token means this account signed out
    await User.findByIdAndUpdate(userId, { pushToken: token });
  }

  /**
   * Check if a username is available
   */
  static async checkUsername(username: string): Promise<{ username: string; available: boolean }> {
    let clean = username.trim().toLowerCase();
    if (!clean.startsWith('@')) {
      clean = `@${clean}`;
    }

    const existing = await User.findOne({ username: clean });
    return {
      username: clean,
      available: !existing,
    };
  }

  /**
   * Dual Lookup: Fetch User Profile by _id or @username
   */
  static async getUserByIdOrUsername(idOrUsername: string, requesterUserId?: string): Promise<Partial<IUser>> {
    const input = idOrUsername.trim().toLowerCase();
    let query: any;

    if (mongoose.Types.ObjectId.isValid(idOrUsername)) {
      query = { _id: idOrUsername };
    } else {
      const formattedUsername = input.startsWith('@') ? input : `@${input}`;
      query = { username: formattedUsername };
    }

    const user = await User.findOne(query)
      .populate('targetCategoryId')
      .populate('batchId')
      .lean();

    if (!user || user.isDeleted) {
      throw new AppError('ইউজার প্রোফাইল পাওয়া যায়নি', 404);
    }

    const isSelf = requesterUserId && (user._id as any).toString() === requesterUserId;

    // Apply Privacy Filters
    const privacy = user.privacySettings || {};
    if (!isSelf && privacy.hideContactInfo) {
      delete (user as any).email;
      delete (user as any).mobile;
    }

    if (!isSelf && (privacy.isPrivateAccount || privacy.showStats === false)) {
      // Private account or hidden scores: leave the exam results out
      delete (user as any).accuracyPercent;
      delete (user as any).totalTestsTaken;
    }

    const targetUserIdStr = (user._id as any).toString();
    const userObjId = new mongoose.Types.ObjectId(targetUserIdStr);

    // Calculate dynamic stats across all posts authored by this user
    const postsCount = await Post.countDocuments({ author: userObjId, status: 'approved', isHidden: { $ne: true } });
    const totalLikes = await Post.aggregate([
      { $match: { author: userObjId } },
      { $group: { _id: null, total: { $sum: '$likesCount' } } },
    ]);
    const computedLikes = totalLikes[0]?.total || 0;

    const followerIds: string[] = Array.isArray(user.followers)
      ? user.followers.map((f: any) => (typeof f === 'string' ? f : (f?._id || f)?.toString()))
      : [];
    const followingIds: string[] = Array.isArray(user.following)
      ? user.following.map((f: any) => (typeof f === 'string' ? f : (f?._id || f)?.toString()))
      : [];

    const followersCount = followerIds.length;
    const followingCount = followingIds.length;

    const isFollowing = Boolean(
      requesterUserId && followerIds.includes(requesterUserId)
    );

    (user as any).postsCount = postsCount;
    (user as any).likesCount = computedLikes;
    (user as any).followersCount = followersCount;
    (user as any).followingCount = followingCount;
    (user as any).isFollowing = isFollowing;
    (user as any).followers = followerIds;
    (user as any).following = followingIds;
    (user as any).canViewFollowList = isSelf || privacy.showFollowList === true;

    return user as any;
  }

  /**
   * Update Profile Information
   */
  static async updateProfile(userId: string, updateData: Partial<IUser>): Promise<IUser> {
    const user = await User.findById(userId);
    if (!user || user.isDeleted) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    if (updateData.username) {
      let cleanUsername = updateData.username.trim().toLowerCase();
      if (!cleanUsername.startsWith('@')) {
        cleanUsername = `@${cleanUsername}`;
      }
      if (cleanUsername !== user.username) {
        const existing = await User.findOne({ username: cleanUsername });
        if (existing) {
          throw new AppError('এই ইউজারনেমটি ইতিপূর্বে অন্য কেউ নিয়েছেন, দয়া করে অন্য একটি নাম চেষ্টা করুন', 400);
        }
        user.username = cleanUsername;
      }
    }

    if (updateData.name) user.name = updateData.name.trim();
    if (updateData.email) user.email = updateData.email.trim().toLowerCase();
    if (updateData.mobile) user.mobile = updateData.mobile.trim();
    if (updateData.bio !== undefined) user.bio = updateData.bio.trim();
    if (updateData.batch !== undefined) user.batch = updateData.batch.trim();
    if (updateData.avatarUrl) user.avatarUrl = updateData.avatarUrl;
    if (updateData.targetCategoryId) user.targetCategoryId = updateData.targetCategoryId;
    if (updateData.batchId) user.batchId = updateData.batchId;

    await user.save();

    const updatedUser = await User.findById(user._id)
      .populate('targetCategoryId')
      .populate('batchId')
      .lean();

    return updatedUser as any;
  }

  /**
   * Update Privacy Settings
   */
  static async updatePrivacySettings(userId: string, settings: Partial<IPrivacySettings>): Promise<IPrivacySettings> {
    const user = await User.findById(userId);
    if (!user || user.isDeleted) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    // Set one key at a time: spreading the stored sub-document would reset the settings not sent
    const keys = ['isPrivateAccount', 'showOnLeaderboard', 'showStats', 'hideContactInfo', 'showFollowList'] as const;
    for (const key of keys) {
      if (typeof settings?.[key] === 'boolean') user.set(`privacySettings.${key}`, settings[key]);
    }

    await user.save();
    return user.privacySettings;
  }

  /**
   * Change Password
   */
  static async changePassword(userId: string, currentPass: string, newPass: string): Promise<boolean> {
    if (!newPass || newPass.length < 6) {
      throw new AppError('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে', 400);
    }

    const user = await User.findById(userId).select('+password +passwordIsTemporary +tempPasswordUsedAt');
    if (!user || user.isDeleted) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    const isMatch = await user.comparePassword(currentPass);
    if (!isMatch) {
      throw new AppError('বর্তমান পাসওয়ার্ডটি সঠিক নয়', 400);
    }

    if (user.passwordIsTemporary && newPass === currentPass) {
      throw new AppError('ওয়ান-টাইম কোডটি নয়, নতুন একটি পাসওয়ার্ড দিন', 400);
    }

    user.password = newPass;
    user.passwordIsTemporary = false;
    user.tempPasswordUsedAt = null;
    await user.save();
    return true;
  }

  /**
   * Follow User (Atomic update)
   */
  static async followUser(currentUserId: string, targetIdOrUsername: string): Promise<{ isFollowing: boolean }> {
    const targetUser = await this.getUserByIdOrUsername(targetIdOrUsername);
    const targetUserId = (targetUser._id as any).toString();

    if (currentUserId === targetUserId) {
      throw new AppError('আপনি নিজেকে ফলো করতে পারবেন না', 400);
    }

    const [updatedFollower, updatedTarget] = await Promise.all([
      User.findByIdAndUpdate(currentUserId, { $addToSet: { following: targetUserId } }, { new: true }),
      User.findByIdAndUpdate(targetUserId, { $addToSet: { followers: currentUserId } }, { new: true }),
    ]);

    const followerCount = updatedTarget?.followers?.length || 0;
    const followingCount = updatedFollower?.following?.length || 0;

    socketService.emitUserFollowUpdated({
      targetUserId,
      followerUserId: currentUserId,
      isFollowing: true,
      targetFollowersCount: followerCount,
      followerFollowingCount: followingCount,
    });

    return { isFollowing: true };
  }

  /**
   * Unfollow User (Atomic update)
   */
  static async unfollowUser(currentUserId: string, targetIdOrUsername: string): Promise<{ isFollowing: boolean }> {
    const targetUser = await this.getUserByIdOrUsername(targetIdOrUsername);
    const targetUserId = (targetUser._id as any).toString();

    const [updatedFollower, updatedTarget] = await Promise.all([
      User.findByIdAndUpdate(currentUserId, { $pull: { following: targetUserId } }, { new: true }),
      User.findByIdAndUpdate(targetUserId, { $pull: { followers: currentUserId } }, { new: true }),
    ]);

    const followerCount = updatedTarget?.followers?.length || 0;
    const followingCount = updatedFollower?.following?.length || 0;

    socketService.emitUserFollowUpdated({
      targetUserId,
      followerUserId: currentUserId,
      isFollowing: false,
      targetFollowersCount: followerCount,
      followerFollowingCount: followingCount,
    });

    return { isFollowing: false };
  }

  /**
   * Get Followers List (Excludes deleted users)
   */
  static async getFollowers(idOrUsername: string, requestingUserId?: string): Promise<Partial<IUser>[]> {
    const targetUser = await this.getUserByIdOrUsername(idOrUsername);
    const targetUserId = (targetUser._id as any).toString();
    const isOwner = requestingUserId && String(requestingUserId) === targetUserId;

    const isPublic = targetUser.privacySettings?.showFollowList === true;

    if (!isOwner && !isPublic) {
      throw new AppError('🔒 এই ইউজারের ফলোয়ার্স তালিকা গোপন রাখা হয়েছে', 403);
    }

    const user = await User.findById(targetUser._id)
      .populate({
        path: 'followers',
        match: { isDeleted: { $ne: true } },
        select: 'name username avatarUrl bio points rankPosition',
      })
      .lean();

    return ((user?.followers as any) || []).filter((f: any) => f !== null);
  }

  /**
   * Get Following List (Excludes deleted users)
   */
  static async getFollowing(idOrUsername: string, requestingUserId?: string): Promise<Partial<IUser>[]> {
    const targetUser = await this.getUserByIdOrUsername(idOrUsername);
    const targetUserId = (targetUser._id as any).toString();
    const isOwner = requestingUserId && String(requestingUserId) === targetUserId;

    const isPublic = targetUser.privacySettings?.showFollowList === true;

    if (!isOwner && !isPublic) {
      throw new AppError('🔒 এই ইউজারের ফলোয়িং তালিকা গোপন রাখা হয়েছে', 403);
    }

    const user = await User.findById(targetUser._id)
      .populate({
        path: 'following',
        match: { isDeleted: { $ne: true } },
        select: 'name username avatarUrl bio points rankPosition',
      })
      .lean();

    return ((user?.following as any) || []).filter((f: any) => f !== null);
  }

  /**
   * Deactivate Account
   */
  static async deactivateAccount(userId: string): Promise<boolean> {
    const user = await User.findById(userId);
    if (!user || user.isDeleted) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    user.isDeactivated = true;
    // Marks that the student did this, so logging in again may undo it
    user.selfDeactivatedAt = new Date();
    await user.save();
    return true;
  }

  /**
   * Soft Delete Account (User is hidden from public app, retained in DB for Admin)
   */
  static async deleteAccount(userId: string, password: string): Promise<boolean> {
    const user = await User.findById(userId).select('+password');
    if (!user || user.isDeleted) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw new AppError('পাসওয়ার্ড সঠিক নয়', 400);
    }

    // Soft delete: keep record in DB for Admin, hide from public app
    user.isDeleted = true;
    user.isActive = false;
    await user.save();
    return true;
  }

  /**
   * Get User Points History Statement (with initial seeding if empty)
   */
  static async getUserPointsHistory(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    const transactions = await PointTransaction.find({ user: userObjId })
      .sort({ createdAt: -1 })
      .lean();

    const user = await User.findById(userId).select('points').lean();
    const currentPoints = user?.points ?? 0;

    const totalEarned = transactions
      .filter((t) => t.type === 'earn')
      .reduce((acc, t) => acc + t.amount, 0);

    const totalDeducted = Math.abs(
      transactions
        .filter((t) => t.type === 'deduct')
        .reduce((acc, t) => acc + t.amount, 0)
    );

    const formattedTransactions = transactions.map((t: any) => ({
      id: t._id.toString(),
      title: t.title,
      category: t.category,
      amount: t.amount,
      type: t.type,
      description: t.description || '',
      referenceId: t.referenceId || '',
      iconName: t.iconName || (t.type === 'earn' ? 'star-outline' : 'remove-circle-outline'),
      bgColor: t.type === 'earn' ? '#D1FAE5' : '#FEE2E2',
      iconColor: t.type === 'earn' ? '#059669' : '#DC2626',
      date: new Date(t.createdAt).toLocaleDateString('bn-BD', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      timeAgo: 'সম্প্রতি',
    }));

    return {
      currentPoints,
      totalEarned,
      totalDeducted,
      transactions: formattedTransactions,
    };
  }

  /**
   * Unlock Model Test Exam (-20 Points)
   */
  static async unlockModelTest(userId: string, examId?: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId);
    if (!user || user.isDeleted) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    if (user.points < 20) {
      throw new AppError('পয়েন্ট অপর্যাপ্ত! মডেল টেস্ট আনলক করতে কমপক্ষে ২০ পয়েন্ট প্রয়োজন।', 400);
    }

    user.points -= 20;
    await user.save();
    socketService.emitPointsUpdated(userId, user.points);

    await PointTransaction.create({
      user: new mongoose.Types.ObjectId(userId),
      title: 'মডেল টেস্ট আনলক ফি',
      category: 'পরীক্ষা প্রস্তুতি',
      amount: -20,
      type: 'deduct',
      description: 'মডেল টেস্ট আনলক করায় অ্যাকাউন্ট থেকে ২০ পয়েন্ট কর্তন করা হয়েছে।',
      referenceId: examId ? `UNLOCK-${examId}` : `UNLOCK-${Date.now()}`,
      iconName: 'trophy-outline',
    });

    return {
      points: user.points,
      message: 'মডেল টেস্ট সফলভাবে আনলক করা হয়েছে (-২০ পয়েন্ট)!',
    };
  }

  /**
   * Get Live App Leaderboard (Podium, List, and Current User Rank)
   */
  static async getLeaderboard(params: { timeframe?: string; category?: string; currentUserId?: string }) {
    const { category, currentUserId, timeframe } = params;

    const filter: any = {
      isDeleted: false,
      isDeactivated: false,
      'privacySettings.showOnLeaderboard': { $ne: false },
    };

    if (category && category !== 'all') {
      // The text is matched literally, never as a pattern of the caller's own
      const pattern = new RegExp(String(category).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const cat = await TargetCategory.findOne({ $or: [{ slug: pattern }, { name: pattern }] }).lean();
      if (cat) {
        filter.targetCategoryId = cat._id;
      }
    }

    const ranked = await UserService.rankUsers(filter, leaderboardPeriod(timeframe));
    const mine = currentUserId ? ranked.find((e) => e.id === String(currentUserId)) : undefined;
    const top = ranked.slice(0, 100);
    const details = await UserService.leaderboardDetails(mine ? [...top, mine] : top);

    const toRow = (e: (typeof ranked)[number]) => {
      const u: any = details.get(e.id) || {};
      const badge = e.rank === 1 ? '👑 গোল্ডেন স্টার' : e.rank === 2 ? '🥈 রানার আপ' : e.rank === 3 ? '🥉 ৩য় স্থান' : undefined;
      return {
        id: e.id,
        rank: e.rank,
        name: u.name || '',
        username: u.username || `@user_${e.id.slice(-4)}`,
        avatar: u.avatarUrl || '',
        points: e.points,
        accuracy: e.accuracy,
        totalTests: e.totalTests,
        streakDays: e.streakDays,
        score: e.score,
        solvedCount: e.solvedCount,
        category: u.targetCategoryId?.name || 'ভার্সিটি ভর্তি',
        batch: u.batchId?.title || 'HSC 2026',
        badge,
        isCurrentUser: e.id === String(currentUserId),
      };
    };

    const mappedUsers = top.map(toRow);

    // Null when the user is hidden from the leaderboard or belongs to another category
    const currentUserRank = mine
      ? {
          ...toRow(mine),
          percentile: `শীর্ষ ${Math.max(1, Math.round((mine.rank / ranked.length) * 100))}%`,
        }
      : null;

    return {
      podium: mappedUsers.slice(0, 3),
      list: mappedUsers.slice(3),
      currentUserRank,
      totalParticipants: ranked.length,
    };
  }

  /**
   * Get Admin Leaderboard Table Data
   */
  static async getAdminLeaderboard() {
    const ranked = await UserService.rankUsers({ isDeleted: false, isDeactivated: false });
    const top = ranked.slice(0, 50);
    const details = await UserService.leaderboardDetails(top);

    return top.map((e) => {
      const u: any = details.get(e.id) || {};
      return {
        rank: e.rank,
        id: e.id,
        name: u.name || '',
        mobile: u.mobile || '',
        avatar: u.avatarUrl,
        targetCategory: u.targetCategoryId?.name || 'ভার্সিটি ভর্তি (Admission)',
        batch: u.batchId?.title || 'HSC 2026',
        totalTests: e.totalTests,
        accuracy: e.accuracy,
        points: e.points,
        streakDays: e.streakDays,
        score: e.score,
      };
    });
  }

  /**
   * Ranks every user matching the filter. All of them are scored before the list is cut,
   * so someone with fewer points but better results is not left out.
   */
  private static async rankUsers(filter: Record<string, unknown>, period?: LeaderboardPeriod) {
    const users = await User.find(filter).select('points streakDays createdAt').lean();
    const ids = users.map((u) => u._id);
    const inPeriod = period ? { createdAt: { $gte: period.since } } : {};

    // Tests and accuracy come only from real exam attempts
    const attemptStats = await ExamAttempt.aggregate([
      { $match: { user: { $in: ids }, ...inPeriod } },
      {
        $group: {
          _id: '$user',
          totalTests: { $sum: 1 },
          totalQuestions: { $sum: '$total' },
          correctQuestions: { $sum: '$correct' },
        },
      },
    ]);
    const statsMap = new Map(attemptStats.map((s) => [String(s._id), s]));

    // For a period, only students who sat an exam in it are listed, with the points earned in it
    const earned = period
      ? await PointTransaction.aggregate([
          { $match: { user: { $in: attemptStats.map((s) => s._id) }, type: 'earn', ...inPeriod } },
          { $group: { _id: '$user', points: { $sum: '$amount' } } },
        ])
      : [];
    const earnedMap = new Map(earned.map((e) => [String(e._id), e.points as number]));
    const listed = period ? users.filter((u) => statsMap.has(String(u._id))) : users;

    return rankLeaderboard(
      listed.map((u) => {
        const s = statsMap.get(String(u._id));
        return {
          id: String(u._id),
          points: period ? Math.round((earnedMap.get(String(u._id)) || 0) * 100) / 100 : u.points || 0,
          streakDays: u.streakDays || 0,
          joinedAt: u.createdAt,
          totalTests: (s?.totalTests || 0) as number,
          solvedCount: (s?.totalQuestions || 0) as number,
          accuracy: s?.totalQuestions ? Math.round((s.correctQuestions / s.totalQuestions) * 100) : 0,
        };
      }),
      period?.fullAccuracyTests
    );
  }

  /** Names and other display fields, loaded only for the rows that are shown */
  private static async leaderboardDetails(entries: { id: string }[]) {
    const users = await User.find({ _id: { $in: entries.map((e) => e.id) } })
      .select('name username mobile avatarUrl targetCategoryId batchId')
      .populate('targetCategoryId', 'name slug')
      .populate('batchId', 'title batchSlug')
      .lean();
    return new Map(users.map((u) => [String(u._id), u]));
  }

  /**
   * Admin adds (positive amount) or removes (negative amount) a user's points, always with a reason.
   * The user sees it in their points history and gets a notification.
   */
  static async adjustPoints(adminId: string, userId: string, rawAmount: unknown, rawReason: unknown) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new AppError('Invalid user ID', 400);
    }
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1_000_000) {
      throw new AppError('সঠিক পয়েন্ট সংখ্যা দিন', 400);
    }
    if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) {
      throw new AppError('পয়েন্টে দশমিকের পর সর্বোচ্চ ২টি সংখ্যা দেওয়া যাবে', 400);
    }
    const reason = typeof rawReason === 'string' ? rawReason.trim() : '';
    if (!reason) throw new AppError('কারণ লিখতে হবে', 400);
    if (reason.length > 300) throw new AppError('কারণ ৩০০ অক্ষরের মধ্যে লিখুন', 400);

    const isAdd = amount > 0;
    const size = Math.abs(amount);

    // One atomic update, so it can't overwrite an unlock or exam result happening at the same moment.
    // A removal only goes through while the balance covers it: points never go below zero.
    const user = await User.findOneAndUpdate(
      { _id: userId, isDeleted: { $ne: true }, ...(isAdd ? {} : { points: { $gte: size } }) },
      [{ $set: { points: { $round: [{ $add: [{ $ifNull: ['$points', 0] }, amount] }, 2] } } }],
      { new: true }
    )
      .select('name points')
      .lean();

    if (!user) {
      const current = await User.findOne({ _id: userId, isDeleted: { $ne: true } }).select('points').lean();
      if (!current) throw new AppError('ইউজার পাওয়া যায়নি', 404);
      throw new AppError(`ইউজারের আছে ${current.points} পয়েন্ট। এর বেশি কাটা যাবে না।`, 400);
    }

    const title = isAdd ? 'অ্যাডমিন পয়েন্ট যোগ করেছেন' : 'অ্যাডমিন পয়েন্ট কেটেছেন';
    await PointTransaction.create({
      user: user._id,
      title,
      category: 'অ্যাডমিন সমন্বয়',
      amount,
      type: isAdd ? 'earn' : 'deduct',
      description: reason,
      referenceId: `ADMIN-${Date.now()}`,
      iconName: isAdd ? 'gift-outline' : 'remove-circle-outline',
      adjustedBy: new mongoose.Types.ObjectId(adminId),
    });

    const bn = (n: number) => n.toLocaleString('bn-BD', { maximumFractionDigits: 2, useGrouping: false });
    // The points have already moved, so a notification problem must not report the change as failed
    try {
      await NotificationService.createAndDispatch({
        recipientId: userId,
        title: isAdd ? `+${bn(size)} পয়েন্ট যোগ হয়েছে 🎉` : `−${bn(size)} পয়েন্ট কাটা হয়েছে`,
        message: `কারণ: ${reason}\nএখন আপনার মোট পয়েন্ট ${bn(user.points)}।`,
        type: 'points',
      });
      socketService.emitPointsUpdated(userId, user.points);
    } catch (err) {
      logger.error({ err, userId }, 'Points notification failed');
    }

    return { userId, points: user.points, amount };
  }
}
