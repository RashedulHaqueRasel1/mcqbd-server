import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface IPrivacySettings {
  isPrivateAccount: boolean;
  showOnLeaderboard: boolean;
  showStats: boolean;
  hideContactInfo: boolean;
  showFollowList: boolean;
}

export interface IUser extends Document {
  name: string;
  username: string; // Unique index, formatted e.g. "@rasel_mcqbd"
  mobile: string;
  email: string;
  password?: string;
  role: 'student' | 'admin' | 'moderator';
  targetCategoryId?: mongoose.Types.ObjectId;
  batchId?: mongoose.Types.ObjectId;
  batch?: string;
  points: number;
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
  privacySettings: IPrivacySettings;
  isTwoFactorEnabled: boolean;
  isVerified: boolean;
  isActive: boolean;
  isDeactivated: boolean;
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

const UserSchema: Schema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    mobile: { type: String, required: true, unique: true, trim: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ['student', 'admin', 'moderator'], default: 'student', index: true },
    targetCategoryId: { type: Schema.Types.ObjectId, ref: 'TargetCategory', index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', index: true },
    batch: { type: String, default: '' },
    points: { type: Number, default: 200 },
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
