import { Notification, INotification } from '../models/notification.model.js';
import { User } from '../models/user.model.js';
import { sendPushNotification } from '../utils/pushNotification.util.js';
import { AppError } from '../utils/appError.js';
import mongoose from 'mongoose';

export class NotificationService {
  /**
   * Fetch all notifications for a recipient user
   */
  static async getUserNotifications(userId: string): Promise<any[]> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new AppError('Invalid User ID', 400);
    }

    const notifications = await Notification.find({ recipientId: userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('senderId', 'name username avatarUrl isVerified')
      .lean();

    return notifications.map((n: any) => ({
      id: n._id.toString(),
      title: n.title,
      description: n.message,
      message: n.message,
      time: n.createdAt,
      read: n.isRead,
      type: n.type || 'notice',
      postId: n.postId ? n.postId.toString() : null,
      sender: n.senderId
        ? {
            id: n.senderId._id.toString(),
            name: n.senderId.name,
            username: n.senderId.username,
            avatarUrl: n.senderId.avatarUrl,
          }
        : null,
    }));
  }

  /**
   * Mark single notification as read
   */
  static async markAsRead(userId: string, notificationId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
      throw new AppError('Invalid Notification ID', 400);
    }

    const notification = await Notification.findOne({ _id: notificationId, recipientId: userId });
    if (notification) {
      notification.isRead = true;
      await notification.save();
      return true;
    }
    return false;
  }

  /**
   * Mark all notifications as read for a user
   */
  static async markAllAsRead(userId: string): Promise<boolean> {
    await Notification.updateMany({ recipientId: userId, isRead: false }, { $set: { isRead: true } });
    return true;
  }

  /**
   * Helper: Create & Dispatch Notification to DB and Push Gateway
   */
  static async createAndDispatch(payload: {
    recipientId: string;
    senderId?: string;
    title: string;
    message: string;
    type?: 'notice' | 'report_update' | 'system' | 'reward' | 'exam' | 'post_like' | 'post_comment' | 'follow';
    postId?: string;
  }): Promise<INotification | null> {
    const { recipientId, senderId, title, message, type = 'notice', postId } = payload;

    if (!recipientId || recipientId === senderId) {
      return null;
    }

    // 1. Save Notification document in MongoDB
    const notif = await Notification.create({
      recipientId,
      senderId: senderId && mongoose.Types.ObjectId.isValid(senderId) ? senderId : undefined,
      title,
      message,
      type,
      postId: postId && mongoose.Types.ObjectId.isValid(postId) ? postId : undefined,
    });

    // 2. Fetch Recipient User to trigger Push Notification
    try {
      const recipient = await User.findById(recipientId).select('pushToken');
      if (recipient && recipient.pushToken) {
        sendPushNotification({
          to: recipient.pushToken,
          title,
          body: message,
          data: { postId, type, notificationId: notif._id.toString() },
        });
      }
    } catch (e) {
      // Non-blocking push notification error
    }

    return notif;
  }
}
