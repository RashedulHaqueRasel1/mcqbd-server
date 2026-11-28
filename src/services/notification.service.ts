import { Notification, INotification } from '../models/notification.model.js';
import { User, INotificationPrefs, NOTIFICATION_PREF_KEYS } from '../models/user.model.js';
import { sendPushNotification } from '../utils/pushNotification.util.js';
import { AppError } from '../utils/appError.js';
import mongoose from 'mongoose';
import { socketService } from '../socket/socket.service.js';
import { logger } from '../utils/logger.js';

const PUSH_BATCH = 50;
const SAVE_BATCH = 1000;

/** The setting that governs each type. Types not listed (ban notices) are always pushed. */
const PREF_OF: Partial<Record<INotification['type'], keyof INotificationPrefs>> = {
  notice: 'announcements',
  system: 'announcements',
  exam: 'announcements',
  post_like: 'social',
  post_comment: 'social',
  follow: 'social',
  reward: 'social',
  points: 'points',
  report_update: 'reports',
};

const wantsPush = (type: INotification['type'], prefs?: Partial<INotificationPrefs>) => {
  const key = PREF_OF[type];
  return !key || (prefs?.pushEnabled !== false && prefs?.[key] !== false);
};

// The app creates one Android channel for each mix of sound and vibration
const channelOf = (prefs?: Partial<INotificationPrefs>) => {
  const sound = prefs?.sound !== false;
  const vibration = prefs?.vibration !== false;
  return sound && vibration ? 'default' : sound ? 'alerts-sound' : vibration ? 'alerts-vibrate' : 'alerts-silent';
};

export class NotificationService {
  static async getPreferences(userId: string): Promise<INotificationPrefs> {
    const user = await User.findById(userId).select('notificationPrefs').lean();
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);
    return Object.fromEntries(
      NOTIFICATION_PREF_KEYS.map((key) => [key, user.notificationPrefs?.[key] !== false])
    ) as unknown as INotificationPrefs;
  }

  /** Changes only the known switches that are sent */
  static async updatePreferences(userId: string, body: Record<string, unknown> = {}): Promise<INotificationPrefs> {
    const current = await this.getPreferences(userId);
    for (const key of NOTIFICATION_PREF_KEYS) {
      const value = body[key];
      if (typeof value === 'boolean') current[key] = value;
    }
    await User.updateOne({ _id: userId }, { $set: { notificationPrefs: current } });
    return current;
  }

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
    type?: INotification['type'];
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

    // 2. Hand it to the open app and the phone; the saved notification stands even if this fails
    this.deliver([notif]).catch((err) => logger.error({ err, recipientId }, 'Notification delivery failed'));

    return notif;
  }

  /**
   * Sends saved notifications to open apps the moment they are made (socket),
   * and to phones where the app is closed (push)
   */
  static async deliver(notifications: INotification[]): Promise<void> {
    for (const n of notifications) {
      socketService.emitNotification({
        id: String(n._id),
        recipientId: String(n.recipientId),
        title: n.title,
        message: n.message,
        type: n.type,
        postId: n.postId ? String(n.postId) : undefined,
        createdAt: n.createdAt,
      });
    }

    const recipients = await User.find({
      _id: { $in: notifications.map((n) => n.recipientId) },
      pushToken: { $nin: ['', null] },
    })
      .select('pushToken notificationPrefs')
      .lean();
    const recipientOf = new Map(recipients.map((u) => [String(u._id), u]));
    const toPush = notifications.filter((n) => {
      const user = recipientOf.get(String(n.recipientId));
      return Boolean(user) && wantsPush(n.type, user!.notificationPrefs);
    });

    // A few at a time, so a notice to everyone does not open thousands of connections at once
    for (let i = 0; i < toPush.length; i += PUSH_BATCH) {
      await Promise.all(
        toPush.slice(i, i + PUSH_BATCH).map((n) => {
          const user = recipientOf.get(String(n.recipientId))!;
          return sendPushNotification({
            to: user.pushToken as string,
            title: n.title,
            body: n.message,
            sound: user.notificationPrefs?.sound === false ? null : 'default',
            channelId: channelOf(user.notificationPrefs),
            data: {
              postId: n.postId ? String(n.postId) : undefined,
              type: n.type,
              notificationId: String(n._id),
            },
          });
        })
      );
    }
  }

  /** One notice to every user matching `userFilter`; returns how many received it */
  static async broadcast(userFilter: Record<string, unknown>, title: string, message: string): Promise<number> {
    const users = await User.find(userFilter).select('_id').lean();
    const saved: INotification[] = [];
    for (let i = 0; i < users.length; i += SAVE_BATCH) {
      const docs = await Notification.insertMany(
        users.slice(i, i + SAVE_BATCH).map((u) => ({ recipientId: u._id, title, message, type: 'notice' }))
      );
      saved.push(...(docs as unknown as INotification[]));
    }
    // The admin does not wait for every phone to be reached
    this.deliver(saved).catch((err) => logger.error({ err }, 'Broadcast delivery failed'));
    return saved.length;
  }
}
