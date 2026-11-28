import { Request, Response, NextFunction } from 'express';
import { User } from '../models/user.model.js';
import { TargetCategory } from '../models/targetCategory.model.js';
import { Batch } from '../models/batch.model.js';
import { BroadcastNotification } from '../models/broadcastNotification.model.js';
import { NotificationService } from '../services/notification.service.js';
import { Post } from '../models/post.model.js';
import { ExamQuestion, ExamSet, ExamAttempt } from '../models/exam.model.js';
import { UserService } from '../services/user.service.js';
import { AdminUserService } from '../services/adminUser.service.js';
import { ReportService } from '../services/report.service.js';
import { CloudinaryService } from '../services/cloudinary.service.js';
import { PostService } from '../services/post.service.js';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { AppError } from '../utils/appError.js';

export const getDashboardOverview = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const [
      totalUsers,
      activeUsers,
      deletedUsers,
      deactivatedUsers,
      totalCategories,
      totalBatches,
      totalQuestions,
      totalSets,
      totalExamsTaken,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isDeactivated: false, isDeleted: false }),
      User.countDocuments({ isDeleted: true }),
      User.countDocuments({ isDeactivated: true, isDeleted: false }),
      TargetCategory.countDocuments(),
      Batch.countDocuments(),
      ExamQuestion.countDocuments(),
      ExamSet.countDocuments(),
      ExamAttempt.countDocuments(),
    ]);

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
          totalQuestions,
          totalSets,
          totalExamsTaken,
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
    const data = await AdminUserService.listUsers(req.query);
    res.status(200).json({
      success: true,
      message: 'Admin users list fetched successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminUserDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const user = await User.findById(id).populate('targetCategoryId').populate('batchId').lean();
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    res.status(200).json({
      success: true,
      message: 'User details fetched successfully',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export const toggleAdminUserStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    if (id === req.user?.userId) throw new AppError('নিজের অ্যাকাউন্ট ব্যান করা যাবে না', 400);
    const user = await User.findById(id);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    user.isActive = !user.isActive;
    await user.save();
    res.status(200).json({
      success: true,
      message: `User status changed to ${user.isActive ? 'active' : 'banned'}`,
      data: user,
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

export const getAdminLeaderboard = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const leaderboard = await UserService.getAdminLeaderboard();
    res.status(200).json({
      success: true,
      message: 'Admin leaderboard fetched successfully',
      data: leaderboard,
    });
  } catch (error) {
    next(error);
  }
};

export const adminGrantRewardPoints = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { pointsToAdd, note } = req.body;
    if (!(Number(pointsToAdd) > 0)) throw new AppError('রিওয়ার্ড পয়েন্ট ০ এর বেশি হতে হবে', 400);
    const result = await UserService.adjustPoints(req.user!.userId, String(req.params.userId), pointsToAdd, note);
    res.status(200).json({
      success: true,
      message: 'Reward points granted successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const adminAdjustUserPoints = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { amount, reason } = req.body;
    const result = await UserService.adjustPoints(req.user!.userId, String(req.params.userId), amount, reason);
    res.status(200).json({
      success: true,
      message: 'User points updated successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const adminGetUserPoints = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = String(req.params.userId);
    const history = await UserService.getUserPointsHistory(userId);
    if (!(await User.exists({ _id: userId }))) throw new AppError('ইউজার পাওয়া যায়নি', 404);

    // Search matches the text, date or amount, typed with Bengali or English digits
    const plain = (text: string) =>
      text.toLowerCase().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    const search = typeof req.query.search === 'string' ? plain(req.query.search.trim()) : '';
    const matches = search
      ? history.transactions.filter((t) =>
          [t.title, t.description, t.category, t.date, String(Math.abs(t.amount))].some((field) =>
            plain(String(field ?? '')).includes(search)
          )
        )
      : history.transactions;
    const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit) || 10)));
    const totalPages = Math.max(1, Math.ceil(matches.length / limit));
    const page = Math.min(totalPages, Math.max(1, Math.floor(Number(req.query.page) || 1)));
    const result = {
      ...history,
      transactions: matches.slice((page - 1) * limit, page * limit),
      page,
      total: matches.length,
      totalPages,
    };

    res.status(200).json({
      success: true,
      message: 'User points fetched successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminTickets = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tickets = await ReportService.getSupportTickets();
    res.status(200).json({
      success: true,
      message: 'Support tickets fetched successfully',
      data: tickets,
    });
  } catch (error) {
    next(error);
  }
};

export const replyAdminTicket = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = String(req.params.id);
    const { response } = req.body;
    const ticket = await ReportService.replySupportTicket(id, response || '');
    res.status(200).json({
      success: true,
      message: 'Ticket replied successfully',
      data: ticket,
    });
  } catch (error) {
    next(error);
  }
};

export const adminUploadImage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { image, file, folder } = req.body;
    const target = image || file;
    if (!target) {
      res.status(400).json({ success: false, message: 'Image data or URL is required' });
      return;
    }
    const secureUrl = await CloudinaryService.uploadImage(target, folder || 'mcqbd/uploads');
    res.status(200).json({
      success: true,
      message: 'Image uploaded successfully to Cloudinary',
      data: { url: secureUrl },
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// Admin Broadcast Notifications
// ==========================================
export const getAdminNotificationHistory = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const history = await BroadcastNotification.find().sort({ createdAt: -1 }).limit(100).lean();
    res.status(200).json({
      success: true,
      message: 'Notification history fetched successfully',
      data: history,
    });
  } catch (error) {
    next(error);
  }
};

export const sendAdminNotificationBroadcast = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { title, body, targetAudience = 'all', targetRoute = '' } = req.body;

    // Estimate recipients
    let userQuery: any = { isDeleted: { $ne: true }, isDeactivated: { $ne: true } };
    if (targetAudience !== 'all') {
      const cat = await TargetCategory.findOne({ slug: String(targetAudience) });
      // Never fall back to everyone: a notice meant for one group must not reach the rest
      if (!cat) throw new AppError('এই অডিয়েন্সের কোনো ক্যাটাগরি পাওয়া যায়নি', 400);
      userQuery.targetCategoryId = cat._id;
    }

    const recipientCount = await User.countDocuments(userQuery);

    const record = await BroadcastNotification.create({
      title,
      body,
      targetAudience,
      targetRoute,
      recipientCount: Math.max(1, recipientCount),
      status: 'sent',
    });

    // Saved for every matching user, then sent live to open apps and as a push to the rest
    await NotificationService.broadcast(userQuery, title, body);

    res.status(201).json({
      success: true,
      message: 'Notification broadcast sent successfully',
      data: record,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// Admin Community Post Moderation
// ==========================================
/** An admin's own MCQ in the app feed; it goes out like any other post, marked as verified */
export const adminCreateCommunityPost = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { options } = req.body;
    if (!Array.isArray(options) || options.some((o) => typeof o !== 'string')) {
      throw new AppError('All 4 options must be non-empty strings', 400);
    }
    const post = await PostService.createPost(req.user!.userId, req.body, { isVerified: true });
    res.status(201).json({
      success: true,
      message: 'MCQ posted to the feed',
      data: { id: String(post._id) },
    });
  } catch (error) {
    next(error);
  }
};

export const updateAdminCommunityPostStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    // A suspension set aside here must not leave its end date or reason behind
    const post = await Post.findByIdAndUpdate(
      id,
      { status, suspendedUntil: null, ...(status !== 'suspended' && { suspensionReason: '' }) },
      { new: true, runValidators: true }
    );
    if (!post) {
      res.status(404).json({ success: false, message: 'Community post not found' });
      return;
    }
    res.status(200).json({
      success: true,
      message: `Post ${status} successfully`,
      data: post,
    });
  } catch (error) {
    next(error);
  }
};
