import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface IPrivacySettings {
  isPrivateAccount: boolean;
  showOnLeaderboard: boolean;
  showStats: boolean;
  hideContactInfo: boolean;
  showFollowList: boolean;
}

/** Which push notifications the user wants; ban notices are always sent */
export interface INotificationPrefs {
  pushEnabled: boolean;
  announcements: boolean;
  social: boolean;
  points: boolean;
  reports: boolean;
  sound: boolean;
  vibration: boolean;
}

export const NOTIFICATION_PREF_KEYS = ['pushEnabled', 'announcements', 'social', 'points', 'reports', 'sound', 'vibration'] as const;

export interface IUser extends Document {
  name: string;
  username: string; // Unique index, formatted e.g. "@rasel_mcqbd"
  mobile: string;
  email: string;
  password?: string;
  /** The password is an admin's one-time code that the user still has to replace */
  passwordIsTemporary?: boolean;
  /** When that code was used to log in; it cannot be used a second time */
  tempPasswordUsedAt?: Date | null;
  role: 'student' | 'admin' | 'moderator';
  targetCategoryId?: mongoose.Types.ObjectId;
  batchId?: mongoose.Types.ObjectId;
  batch?: string;
  points: number;
  unlockedSets?: mongoose.Types.ObjectId[];
  /** Exam questions kept to look at later, oldest first */
  savedQuestions?: mongoose.Types.ObjectId[];
  streakDays: number;
  lastDailyCheckInDate?: Date;
  rankPosition: number;
  totalTestsTaken: number;
  accuracyPercent: number;
  likesCount: number;
  avatarUrl: string;
  bio: string;
  followers: mongoose.Types.ObjectId[];
  following: mongoose.Types.ObjectId[];
  savedPosts: mongoose.Types.ObjectId[];
  pushToken?: string;
  notificationPrefs?: INotificationPrefs;
  privacySettings: IPrivacySettings;
  isTwoFactorEnabled: boolean;
  isVerified: boolean;
  isActive: boolean;
  isDeactivated: boolean;
  /** Set when the user deactivated the account themselves; logging in then brings it back */
  selfDeactivatedAt?: Date | null;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const PrivacySettingsSchema = new Schema<IPrivacySettings>(
  {
    isPrivateAccount: { type: Boolean, default: false },
    showOnLeaderboard: { type: Boolean, default: true },
    showStats: { type: Boolean, default: true },
    hideContactInfo: { type: Boolean, default: true },
    showFollowList: { type: Boolean, default: false },
  },
  { _id: false }
);

const NotificationPrefsSchema = new Schema<INotificationPrefs>(
  {
    pushEnabled: { type: Boolean, default: true },
    announcements: { type: Boolean, default: true },
    social: { type: Boolean, default: true },
    points: { type: Boolean, default: true },
    reports: { type: Boolean, default: true },
    sound: { type: Boolean, default: true },
    vibration: { type: Boolean, default: true },
  },
  { _id: false }
);

const UserSchema: Schema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    mobile: { type: String, required: true, unique: true, trim: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    password: { type: String, required: true, select: false },
    // Hidden unless explicitly selected, so public profiles never reveal them
    passwordIsTemporary: { type: Boolean, default: false, select: false },
    tempPasswordUsedAt: { type: Date, default: null, select: false },
    role: { type: String, enum: ['student', 'admin', 'moderator'], default: 'student', index: true },
    targetCategoryId: { type: Schema.Types.ObjectId, ref: 'TargetCategory', index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', index: true },
    batch: { type: String, default: '' },
    points: { type: Number, default: 200 },
    // Exam sets bought with points; they stay unlocked for good. Hidden unless explicitly selected.
    unlockedSets: { type: [{ type: Schema.Types.ObjectId, ref: 'ExamSet' }], select: false, default: undefined },
    savedQuestions: { type: [{ type: Schema.Types.ObjectId, ref: 'ExamQuestion' }], select: false, default: undefined },
    streakDays: { type: Number, default: 0 },
    lastDailyCheckInDate: { type: Date },
    rankPosition: { type: Number, default: 0 },
    totalTestsTaken: { type: Number, default: 0 },
    accuracyPercent: { type: Number, default: 0 },
    likesCount: { type: Number, default: 0 },
    avatarUrl: {
      type: String,
      default: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80',
    },
    bio: { type: String, default: 'MCQ BD Candidate' },
    followers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    following: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    savedPosts: [{ type: Schema.Types.ObjectId, ref: 'Post' }],
    pushToken: { type: String, default: '' },
    // Absent until the user changes something: everything is on
    notificationPrefs: { type: NotificationPrefsSchema, default: undefined },
    privacySettings: {
      type: PrivacySettingsSchema,
      default: () => ({
        isPrivateAccount: false,
        showOnLeaderboard: true,
        showStats: true,
        hideContactInfo: true,
        showFollowList: false,
      }),
    },
    isTwoFactorEnabled: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true, index: true },
    isDeactivated: { type: Boolean, default: false, index: true },
    selfDeactivatedAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false, index: true },
  },
  {
    timestamps: true,
  }
);

// High-concurrency query optimization indexes
UserSchema.index({ username: 1, isActive: 1 });
UserSchema.index({ mobile: 1, isActive: 1 });
UserSchema.index({ email: 1, isActive: 1 });
UserSchema.index({ isDeleted: 1, isActive: 1 });

// Pre-save hook to hash password securely
UserSchema.pre<IUser>('save', async function (next) {
  if (!this.isModified('password') || !this.password) {
    return next();
  }
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error as Error);
  }
});

// Compare password helper method
UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.model<IUser>('User', UserSchema);
