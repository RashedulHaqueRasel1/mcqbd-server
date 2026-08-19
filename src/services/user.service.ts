import mongoose from 'mongoose';
import { User, IUser, IPrivacySettings } from '../models/user.model.js';
import { Post } from '../models/post.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { AppError } from '../utils/appError.js';
import { socketService } from '../socket/socket.service.js';

export class UserService {
  /**
   * Update User Push Token for FCM / Push Notifications
   */
  static async updatePushToken(userId: string, pushToken: string): Promise<void> {
    if (!pushToken || !pushToken.trim()) {
      return;
    }
    await User.findByIdAndUpdate(userId, { pushToken: pushToken.trim() });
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

    if (!isSelf && privacy.isPrivateAccount) {
      // If private account and not self, sanitize private stats
      delete (user as any).accuracyPercent;
      delete (user as any).totalTestsTaken;
    }

    const targetUserIdStr = (user._id as any).toString();
    const userObjId = new mongoose.Types.ObjectId(targetUserIdStr);

    // Calculate dynamic stats across all posts authored by this user
    const postsCount = await Post.countDocuments({ author: userObjId, status: 'approved' });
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

    user.privacySettings = {
      ...user.privacySettings,
      ...settings,
    };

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

    const user = await User.findById(userId).select('+password');
    if (!user || user.isDeleted) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    const isMatch = await user.comparePassword(currentPass);
    if (!isMatch) {
      throw new AppError('বর্তমান পাসওয়ার্ডটি সঠিক নয়', 400);
    }

    user.password = newPass;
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
    const currentPoints = user?.points ?? 66;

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
}
