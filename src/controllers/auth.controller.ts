import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';

export const checkMobile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { mobile } = req.body;
    const result = await AuthService.checkMobile(mobile);
    res.status(200).json({
      success: true,
      message: result.exists ? 'Account exists for this mobile number' : 'Mobile number available for registration',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const sendOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { mobile, purpose = 'register' } = req.body;
    const result = await AuthService.sendOtp(mobile, purpose);
    res.status(200).json({
      success: true,
      message: result.message,
      ...(result.testOtp ? { testOtp: result.testOtp } : {}),
    });
  } catch (error) {
    next(error);
  }
};

export const verifyOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { mobile, code, purpose = 'register' } = req.body;
    await AuthService.verifyOtp(mobile, code, purpose);
    res.status(200).json({
      success: true,
      message: 'ওটিপি কোড সফলভাবে যাচাই করা হয়েছে!',
    });
  } catch (error) {
    next(error);
  }
};

export const register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await AuthService.register(req.body);
    res.status(201).json({
      success: true,
      message: 'নিবন্ধন সফলভাবে সম্পন্ন হয়েছে!',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { mobile, mobileOrEmail, mobileOrEmailOrUsername, identifier, password } = req.body;
    const loginInput = mobile || mobileOrEmail || mobileOrEmailOrUsername || identifier;
    const result = await AuthService.login(loginInput, password);
    res.status(200).json({
      success: true,
      message: 'সফলভাবে লগইন হয়েছে!',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { mobile } = req.body;
    const result = await AuthService.sendOtp(mobile, 'forgot_password');
    res.status(200).json({
      success: true,
      message: result.message,
      ...(result.testOtp ? { testOtp: result.testOtp } : {}),
    });
  } catch (error) {
    next(error);
  }
};

export const resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { mobile, code, newPassword } = req.body;
    await AuthService.resetPassword(mobile, code, newPassword);
    res.status(200).json({
      success: true,
      message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।',
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const user = await AuthService.getProfile(userId);
    res.status(200).json({
      success: true,
      message: 'User profile fetched successfully',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};
