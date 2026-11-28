import { Request, Response, NextFunction } from 'express';
import { UserService } from '../services/user.service.js';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';

export const checkUsername = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const username = (req.query.username as string) || '';
    const result = await UserService.checkUsername(username);
    res.status(200).json({
      success: true,
      message: result.available ? 'Username is available' : 'Username is already taken',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getUserProfile = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const idOrUsername = req.params.idOrUsername as string;
    const requesterUserId = req.user?.userId;
    const user = await UserService.getUserByIdOrUsername(idOrUsername, requesterUserId);
    res.status(200).json({
      success: true,
      message: 'User profile fetched successfully',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const user = await UserService.updateProfile(userId, req.body);
    res.status(200).json({
      success: true,
      message: 'প্রোফাইল সফলভাবে আপডেট করা হয়েছে!',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export const updatePrivacySettings = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const settings = await UserService.updatePrivacySettings(userId, req.body);
    res.status(200).json({
      success: true,
      message: 'প্রাইভেসি সেটিং আপডেট করা হয়েছে!',
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

export const changePassword = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const { currentPassword, newPassword } = req.body;
    await UserService.changePassword(userId, currentPassword, newPassword);
    res.status(200).json({
      success: true,
      message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে 🔒',
    });
  } catch (error) {
    next(error);
  }
};

export const followUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const idOrUsername = req.params.idOrUsername as string;
    const result = await UserService.followUser(userId, idOrUsername);
    res.status(200).json({
      success: true,
      message: 'ফলো করা শুরু করেছেন 👥',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const unfollowUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const idOrUsername = req.params.idOrUsername as string;
    const result = await UserService.unfollowUser(userId, idOrUsername);
    res.status(200).json({
      success: true,
      message: 'আনফলো করা হয়েছে',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getFollowers = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const idOrUsername = req.params.idOrUsername as string;
    const requestingUserId = req.user?.userId;
    const followers = await UserService.getFollowers(idOrUsername, requestingUserId);
    res.status(200).json({
      success: true,
      message: 'Followers list fetched successfully',
      data: followers,
    });
  } catch (error) {
    next(error);
  }
};

export const getFollowing = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const idOrUsername = req.params.idOrUsername as string;
    const requestingUserId = req.user?.userId;
    const following = await UserService.getFollowing(idOrUsername, requestingUserId);
    res.status(200).json({
      success: true,
      message: 'Following list fetched successfully',
      data: following,
    });
  } catch (error) {
    next(error);
  }
};

export const deactivateAccount = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    await UserService.deactivateAccount(userId);
    res.status(200).json({
      success: true,
      message: 'আপনার অ্যাকাউন্টটি সাময়িকভাবে ডিঅ্যাক্টিভেট করা হয়েছে।',
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAccount = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const { password } = req.body;
    await UserService.deleteAccount(userId, password);
    res.status(200).json({
      success: true,
      message: 'আপনার অ্যাকাউন্টটি স্থায়ীভাবে মুছে ফেলা হয়েছে।',
    });
  } catch (error) {
    next(error);
  }
};

export const getUserPointsHistory = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const data = await UserService.getUserPointsHistory(userId);
    res.status(200).json({
      success: true,
      message: 'পয়েন্ট স্টেটমেন্ট সফলভাবে উদ্ধার করা হয়েছে',
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const unlockModelTest = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const { examId } = req.body;
    const result = await UserService.unlockModelTest(userId, examId);
    res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updatePushToken = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const { pushToken } = req.body;
    await UserService.updatePushToken(userId, pushToken);
    res.status(200).json({
      success: true,
      message: 'Push token updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const getLeaderboard = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { timeframe = 'weekly', category = 'all' } = req.query;
    const currentUserId = req.user?.userId;
    const data = await UserService.getLeaderboard({
      timeframe: timeframe as string,
      category: category as string,
      currentUserId,
    });
    res.status(200).json({
      success: true,
      message: 'Leaderboard fetched successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
};

