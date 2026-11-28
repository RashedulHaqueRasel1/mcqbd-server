import mongoose, { Document, Schema } from 'mongoose';

/** What an admin can stop a user from doing */
export const RESTRICTION_TYPES = [
  'login',
  'exam',
  'unlock',
  'post',
  'comment',
  'like',
  'vote',
  'follow',
  'report',
  'profile',
] as const;
export type RestrictionType = (typeof RESTRICTION_TYPES)[number];

/**
 * One ban: a set of blocked actions with a reason and an optional end time.
 * It is in force until `expiresAt` passes or an admin lifts it; it is never deleted.
 */
export interface IUserRestriction extends Document {
  user: mongoose.Types.ObjectId;
  types: RestrictionType[];
  reason: string;
  /** null = until an admin lifts it */
  expiresAt: Date | null;
  createdBy: mongoose.Types.ObjectId;
  liftedAt: Date | null;
  liftedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UserRestrictionSchema = new Schema<IUserRestriction>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    types: { type: [{ type: String, enum: RESTRICTION_TYPES }], required: true },
    reason: { type: String, required: true, trim: true },
    expiresAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    liftedAt: { type: Date, default: null },
    liftedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

UserRestrictionSchema.index({ user: 1, liftedAt: 1, expiresAt: 1 });
UserRestrictionSchema.index({ liftedAt: 1, expiresAt: 1 });

export const UserRestriction = mongoose.model<IUserRestriction>('UserRestriction', UserRestrictionSchema);
