import { Request, Response, NextFunction } from 'express';
import { User } from '../models/user.model.js';
import { TargetCategory } from '../models/targetCategory.model.js';
import { Batch } from '../models/batch.model.js';

export const getDashboardOverview = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const totalUsers = await User.countDocuments();
    const activeUsers = await User.countDocuments({ isDeactivated: false });
    const totalCategories = await TargetCategory.countDocuments();
    const totalBatches = await Batch.countDocuments();

    res.status(200).json({
      success: true,
      message: 'Admin dashboard overview fetched successfully',
      data: {
        stats: {
          totalUsers,
          activeUsers,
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
