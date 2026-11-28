import mongoose from 'mongoose';
import { User, IUser } from '../models/user.model.js';
import { OtpSession } from '../models/otpSession.model.js';
import { TargetCategory } from '../models/targetCategory.model.js';
import { Batch } from '../models/batch.model.js';
import { Post } from '../models/post.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { AppError } from '../utils/appError.js';
import { RestrictionService } from './restriction.service.js';
import { ENV } from '../config/env.config.js';
import { generateAccessToken, generateRefreshToken } from '../utils/jwt.util.js';
import { sendWelcomeEmail, sendOtpVerificationEmail } from '../utils/email.util.js';
import { logger } from '../utils/logger.js';

export interface RegisterDto {
  name: string;
  username?: string;
  mobile: string;
  email: string;
  password: string;
  targetCategoryId?: string;
  batchId?: string;
}

export class AuthService {
  /**
   * Check if a mobile number is already registered in DB
   */
  static async checkMobile(mobile: string): Promise<{ exists: boolean }> {
    const cleanMobile = mobile.trim();
    if (cleanMobile.length !== 11 || !cleanMobile.startsWith('01')) {
      throw new AppError('দয়া করে সঠিক ১১ ডিজিটের মোবাইল নম্বর প্রদান করুন', 400);
    }
    const user = await User.findOne({ mobile: cleanMobile }).select('_id');
    return { exists: Boolean(user) };
  }

  /**
   * Send OTP code for registration or password reset
   */
  static async sendOtp(mobile: string, purpose: 'register' | 'forgot_password'): Promise<{ message: string; testOtp?: string }> {
    const cleanMobile = mobile.trim();
    if (cleanMobile.length !== 11 || !cleanMobile.startsWith('01')) {
      throw new AppError('দয়া করে সঠিক ১১ ডিজিটের মোবাইল নম্বর প্রদান করুন', 400);
    }

    if (purpose === 'forgot_password') {
      const user = await User.findOne({ mobile: cleanMobile });
      if (!user) {
        throw new AppError('এই নম্বরটি দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি', 444);
      }
    }

    let otpCode = ENV.DEFAULT_TEST_OTP; // '1234'
    if (ENV.ENABLE_SMS_GATEWAY && ENV.NODE_ENV === 'production') {
      otpCode = Math.floor(1000 + Math.random() * 9000).toString();
      logger.info(`Sending SMS Gateway OTP ${otpCode} to ${cleanMobile}`);
    } else {
      logger.info(`[DEV MODE] Generated Test OTP: ${otpCode} for ${cleanMobile}`);
    }

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await OtpSession.findOneAndUpdate(
      { mobile: cleanMobile, purpose },
      {
        mobile: cleanMobile,
        code: otpCode,
        purpose,
        isVerified: false,
        attempts: 0,
        expiresAt,
      },
      { upsert: true, new: true }
    );

    return {
      message: `ওটিপি কোড পাঠানো হয়েছে ${cleanMobile} নাম্বারে`,
      ...(ENV.NODE_ENV !== 'production' ? { testOtp: otpCode } : {}),
    };
  }

  /**
   * Verify 4-digit OTP Code
   */
  static async verifyOtp(mobile: string, code: string, purpose: 'register' | 'forgot_password'): Promise<boolean> {
    const cleanMobile = mobile.trim();
    const cleanCode = code.trim();

    if (!cleanCode || cleanCode.length !== 4) {
      throw new AppError('দয়া করে ৪ ডিজিটের ওটিপি কোডটি লিখুন', 400);
    }

    if (ENV.NODE_ENV !== 'production' && cleanCode === ENV.DEFAULT_TEST_OTP) {
      await OtpSession.findOneAndUpdate(
        { mobile: cleanMobile, purpose },
        { isVerified: true }
      );
      return true;
    }

    const session = await OtpSession.findOne({ mobile: cleanMobile, purpose });
    if (!session) {
      throw new AppError('ওটিপি সেশন খুঁজে পাওয়া যায়নি বা মেয়াদ্দাউত্তীর্ণ হয়েছে। পুনরায় কোড পাঠান।', 400);
    }

    if (session.code !== cleanCode) {
      session.attempts += 1;
      await session.save();
      throw new AppError('ভুল ওটিপি কোড। সঠিক কোডটি পুনরায় প্রদান করুন।', 400);
    }

    session.isVerified = true;
    await session.save();
    return true;
  }

  /**
   * Complete User Registration
   */
  static async register(dto: RegisterDto): Promise<{ user: Partial<IUser>; accessToken: string; refreshToken: string; welcomeBonus?: number }> {
    const cleanMobile = dto.mobile.trim();
    const cleanEmail = dto.email.toLowerCase().trim();

    const existingMobile = await User.findOne({ mobile: cleanMobile });
    if (existingMobile) {
      throw new AppError('এই মোবাইল নম্বরে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা আছে।', 400);
    }

    const existingEmail = await User.findOne({ email: cleanEmail });
    if (existingEmail) {
      throw new AppError('এই ইমেইল এড্রেসে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা আছে।', 400);
    }

    // Auto-generate formatted username if not provided (e.g., "@rasel_1234")
    let finalUsername = dto.username?.trim();
    if (finalUsername) {
      if (!finalUsername.startsWith('@')) {
        finalUsername = `@${finalUsername.toLowerCase()}`;
      } else {
        finalUsername = finalUsername.toLowerCase();
      }
      const existingUsername = await User.findOne({ username: finalUsername });
      if (existingUsername) {
        throw new AppError('এই ইউজারনেমটি ইতিমধ্যে নেওয়া হয়ে গেছে। অন্য একটি ইউজারনেম পছন্দ করুন।', 400);
      }
    } else {
      const baseName = dto.name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      finalUsername = `@${baseName || 'student'}_${randomSuffix}`;
    }

    const otpSession = await OtpSession.findOne({ mobile: cleanMobile, purpose: 'register' });
    if (ENV.NODE_ENV === 'production' && (!otpSession || !otpSession.isVerified)) {
      throw new AppError('মোবাইল নম্বর যাচাইকরণ সম্পন্ন হয়নি। প্রথমে ওটিপি যাচাই করুন।', 400);
    }

    let targetCatId = dto.targetCategoryId;
    let batchId = dto.batchId;

    if (!targetCatId) {
      const admissionCat = await TargetCategory.findOne({ slug: 'admission' });
      if (admissionCat) {
        targetCatId = (admissionCat._id as any).toString();
      }
    }

    if (!batchId && targetCatId) {
      const defaultBatch = await Batch.findOne({ targetCategoryId: targetCatId, isActive: true }).sort({ order: 1 });
      if (defaultBatch) {
        batchId = (defaultBatch._id as any).toString();
      }
    }

    const newUser = await User.create({
      name: dto.name.trim(),
      username: finalUsername,
      mobile: cleanMobile,
      email: cleanEmail,
      password: dto.password,
      targetCategoryId: targetCatId,
      batchId: batchId,
      role: 'student',
      points: 200,
      lastDailyCheckInDate: new Date(),
      isVerified: true,
    });

    // Create real PointTransaction entry for 200 points welcome bonus!
    await PointTransaction.create({
      user: newUser._id,
      title: 'নতুন একাউন্ট স্বাগতম বোনাস',
      category: 'রেজিস্ট্রেশন বোনাস',
      amount: 200,
      type: 'earn',
      description: 'MCQ BD প্ল্যাটফর্মে সফলভাবে অ্যাকাউন্ট তৈরি করায় ২০০ ওয়েলকাম পয়েন্ট অর্জিত হয়েছে।',
      referenceId: 'WELCOME-200',
      iconName: 'trophy-outline',
    });

    const populatedUser = await User.findById(newUser._id)
      .populate('targetCategoryId')
      .populate('batchId')
      .lean();

    const accessToken = generateAccessToken({ userId: (newUser._id as any).toString(), role: newUser.role });
    const refreshToken = generateRefreshToken({ userId: (newUser._id as any).toString() });

    await OtpSession.deleteOne({ mobile: cleanMobile, purpose: 'register' });

    // Send Brevo High-Deliverability Welcome Email Notification
    sendWelcomeEmail(cleanEmail, dto.name.trim()).catch((err) => {
      logger.error(`Welcome email dispatch error: ${err.message}`);
    });

    return {
      user: populatedUser as any,
      accessToken,
      refreshToken,
      welcomeBonus: 200,
    };
  }

  /**
   * Authenticate User Login
   */
  static async login(
    mobileOrEmailOrUsername: string,
    password: string
  ): Promise<{ user: Partial<IUser>; accessToken: string; refreshToken: string; dailyRewardEarned?: number }> {
    if (!mobileOrEmailOrUsername || typeof mobileOrEmailOrUsername !== 'string' || !password) {
      throw new AppError('দয়া করে মোবাইল নম্বর এবং পাসওয়ার্ড প্রদান করুন', 400);
    }
    const input = mobileOrEmailOrUsername.trim().toLowerCase();

    // Query user by mobile, email, or username (with or without @)
    const formattedUsername = input.startsWith('@') ? input : `@${input}`;
    const user = await User.findOne({
      $or: [
        { mobile: input },
        { email: input },
        { username: input },
        { username: formattedUsername },
      ],
    })
      .select('+password +passwordIsTemporary +tempPasswordUsedAt')
      .populate('targetCategoryId')
      .populate('batchId');

    if (!user) {
      throw new AppError('ইউজার তথ্য বা পাসওয়ার্ড ভুল হয়েছে। সঠিক তথ্য দিয়ে চেষ্টা করুন।', 401);
    }

    if (user.isDeleted) {
      throw new AppError('আপনার অ্যাকাউন্টটি মুছে ফেলা হয়েছে। পুনরুদ্ধারের জন্য সাপোর্টে যোগাযোগ করুন।', 403);
    }

    // An account the student deactivated comes back below, once the password is confirmed
    if (!user.isActive || (user.isDeactivated && !user.selfDeactivatedAt)) {
      throw new AppError('আপনার অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে। সাপোর্টে যোগাযোগ করুন।', 403);
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw new AppError('ইউজার তথ্য বা পাসওয়ার্ড ভুল হয়েছে। সঠিক তথ্য দিয়ে চেষ্টা করুন।', 401);
    }

    // Checked after the password, so only the owner learns about a ban
    await RestrictionService.assertAllowed(String(user._id), 'login');

    if (user.isDeactivated) {
      await User.updateOne({ _id: user._id }, { $set: { isDeactivated: false, selfDeactivatedAt: null } });
      user.isDeactivated = false;
    }

    // An admin's one-time code opens the account exactly once. Claimed in the database,
    // so two logins at the same moment cannot both succeed.
    if (user.passwordIsTemporary) {
      const claimed = await User.updateOne(
        { _id: user._id, passwordIsTemporary: true, tempPasswordUsedAt: null },
        { $set: { tempPasswordUsedAt: new Date() } }
      );
      if (!claimed.modifiedCount) {
        throw new AppError(
          'এই ওয়ান-টাইম কোডটি একবার ব্যবহার হয়ে গেছে। নতুন কোডের জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।',
          401
        );
      }
    }

    // Atomic Daily Check-in Bonus (+2 Points per calendar day on login)
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { lastDailyCheckInDate: { $exists: false } },
          { lastDailyCheckInDate: null },
          { lastDailyCheckInDate: { $lt: startOfToday } },
        ],
      },
      {
        $inc: { points: 2 },
        $set: { lastDailyCheckInDate: now },
      },
      { new: true }
    );

    let dailyRewardEarned = 0;
    if (updatedUser) {
      dailyRewardEarned = 2;
      await PointTransaction.create({
        user: updatedUser._id,
        title: 'দৈনিক অ্যাপ চেক-ইন বোনাস',
        category: 'ডেইলি রিওয়ার্ড',
        amount: 2,
        type: 'earn',
        description: 'আজকে অ্যাপে লগইন করার জন্য ২ ডেইলি বোনাস পয়েন্ট অর্জিত হয়েছে।',
        referenceId: `DAILY-${startOfToday.toISOString().split('T')[0]}`,
        iconName: 'flame-outline',
      });
      user.points = updatedUser.points;
      user.lastDailyCheckInDate = updatedUser.lastDailyCheckInDate;
    }

    const accessToken = generateAccessToken({ userId: (user._id as any).toString(), role: user.role });
    const refreshToken = generateRefreshToken({ userId: (user._id as any).toString() });

    const userObj = user.toObject();
    delete userObj.password;
    delete userObj.tempPasswordUsedAt;
    if (updatedUser) {
      userObj.points = updatedUser.points;
      userObj.lastDailyCheckInDate = updatedUser.lastDailyCheckInDate;
    }

    return {
      user: userObj as any,
      accessToken,
      refreshToken,
      dailyRewardEarned,
    };
  }

  /**
   * Reset Password
   */
  static async resetPassword(mobile: string, code: string, newPassword: string): Promise<boolean> {
    const cleanMobile = mobile.trim();
    if (newPassword.length < 6) {
      throw new AppError('পাসওয়ার্ড অবশ্যই কমপক্ষে ৬ ডিজিটের হতে হবে', 400);
    }

    await this.verifyOtp(cleanMobile, code, 'forgot_password');

    const user = await User.findOne({ mobile: cleanMobile });
    if (!user) {
      throw new AppError('ইউজার পাওয়া যায়নি', 404);
    }

    user.password = newPassword;
    user.passwordIsTemporary = false;
    user.tempPasswordUsedAt = null;
    await user.save();

    await OtpSession.deleteOne({ mobile: cleanMobile, purpose: 'forgot_password' });
    return true;
  }

  /**
   * Get Current Authenticated User Profile
   */
  static async getProfile(userId: string): Promise<IUser> {
    const user = await User.findById(userId)
      .select('+passwordIsTemporary')
      .populate('targetCategoryId')
      .populate('batchId')
      .lean();

    if (!user || user.isDeleted) {
      throw new AppError('ইউজার প্রোফাইল পাওয়া যায়নি', 404);
    }

    // Atomic Daily Check-in Bonus (+2 Points per calendar day)
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: userId,
        $or: [
          { lastDailyCheckInDate: { $exists: false } },
          { lastDailyCheckInDate: null },
          { lastDailyCheckInDate: { $lt: startOfToday } },
        ],
      },
      {
        $inc: { points: 2 },
        $set: { lastDailyCheckInDate: now },
      },
      { new: true }
    );

    let dailyRewardEarned = 0;
    if (updatedUser) {
      dailyRewardEarned = 2;
      await PointTransaction.create({
        user: updatedUser._id,
        title: 'দৈনিক অ্যাপ চেক-ইন বোনাস',
        category: 'ডেইলি রিওয়ার্ড',
        amount: 2,
        type: 'earn',
        description: 'আজকে অ্যাপে প্রবেশ করার জন্য ২ ডেইলি বোনাস পয়েন্ট অর্জিত হয়েছে।',
        referenceId: `DAILY-${startOfToday.toISOString().split('T')[0]}`,
        iconName: 'flame-outline',
      });
      (user as any).points = updatedUser.points;
      (user as any).lastDailyCheckInDate = updatedUser.lastDailyCheckInDate;
    }

    const userObjId = new mongoose.Types.ObjectId(userId.toString());

    // Calculate total posts count authored by this user
    const postsCount = await Post.countDocuments({ author: userObjId, status: 'approved', isHidden: { $ne: true } });

    // Calculate actual total likes count across all posts authored by this user
    const totalLikes = await Post.aggregate([
      { $match: { author: userObjId } },
      { $group: { _id: null, total: { $sum: '$likesCount' } } },
    ]);
    const computedLikes = totalLikes[0]?.total || 0;

    const followersCount = Array.isArray(user.followers) ? user.followers.length : 0;
    const followingCount = Array.isArray(user.following) ? user.following.length : 0;

    return {
      ...user,
      dailyRewardEarned,
      postsCount,
      likesCount: computedLikes,
      followersCount,
      followingCount,
      followers: followersCount,
      following: followingCount,
    } as any;
  }
}
