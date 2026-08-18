import { Request, Response, NextFunction } from 'express';
import { User } from '../models/user.model.js';
import { TargetCategory } from '../models/targetCategory.model.js';
import { Batch } from '../models/batch.model.js';

export const getDashboardOverview = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const totalUsers = await User.countDocuments();
    const activeUsers = await User.countDocuments({ isDeactivated: false, isDeleted: false });
    const deletedUsers = await User.countDocuments({ isDeleted: true });
    const deactivatedUsers = await User.countDocuments({ isDeactivated: true, isDeleted: false });
    const totalCategories = await TargetCategory.countDocuments();
    const totalBatches = await Batch.countDocuments();

    res.status(200).json({
      success: true,
      message: 'Admin dashboard overview fetched successfully',
      data: {
        stats: {
          totalUsers,
          activeUsers,
          deletedUsers,
          deactivatedUsers,
          totalCategories,
          totalBatches,
          totalExamsTaken: 0,
          serverStatus: 'Healthy',
          uptime: Math.floor(process.uptime()),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminUsersList = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status = 'all', page = '1', limit = '20', search = '' } = req.query;
    const queryFilter: any = {};

    if (status === 'deleted') {
      queryFilter.isDeleted = true;
    } else if (status === 'deactivated') {
      queryFilter.isDeactivated = true;
      queryFilter.isDeleted = false;
    } else if (status === 'active') {
      queryFilter.isDeleted = false;
      queryFilter.isDeactivated = false;
    }

    if (search) {
      const searchRegex = new RegExp(search as string, 'i');
      queryFilter.$or = [{ name: searchRegex }, { username: searchRegex }, { mobile: searchRegex }, { email: searchRegex }];
    }

    const pageNum = parseInt(page as string, 10) || 1;
    const limitNum = parseInt(limit as string, 10) || 20;
    const skip = (pageNum - 1) * limitNum;

    const users = await User.find(queryFilter)
      .populate('targetCategoryId')
      .populate('batchId')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean();

    const total = await User.countDocuments(queryFilter);

    res.status(200).json({
      success: true,
      message: 'Admin users list fetched successfully',
      data: {
        users,
        pagination: {
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminSettings = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({
      success: true,
      message: 'Admin settings fetched successfully',
      data: {
        appName: 'MCQ BD',
        appVersion: '1.0.0',
        maintenanceMode: false,
        registrationOpen: true,
        supportEmail: 'support@mcqbd.com',
        otpConfig: {
          testMode: true,
          gatewayOperator: 'Greenweb',
          apiToken: 'gw_live_token_mcqbd_991823',
        },
        activeSessions: [
          {
            id: 'sess_1',
            device: 'Windows PC - Chrome Browser',
            ipAddress: '103.230.104.12',
            lastActive: 'Active Now',
            isCurrent: true,
          },
          {
            id: 'sess_2',
            device: 'MacBook Pro - Safari Browser',
            ipAddress: '27.147.190.5',
            lastActive: '2 hours ago',
            isCurrent: false,
          },
        ],
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateAdminSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const updates = req.body;
    res.status(200).json({
      success: true,
      message: 'Admin settings updated successfully',
      data: updates,
    });
  } catch (error) {
    next(error);
  }
};
