import mongoose, { Schema, Document } from 'mongoose';

export type ReportType = 'post' | 'user' | 'comment';
export type ReportStatus = 'pending' | 'resolved' | 'rejected';

export interface IReport extends Document {
  reportType: ReportType;
  postId?: mongoose.Types.ObjectId;
  reportedUserId?: mongoose.Types.ObjectId;
  reporterId: mongoose.Types.ObjectId;
  authorId?: mongoose.Types.ObjectId;
  reason: string;
  description: string;
  suggestedCorrectOption?: string;
  status: ReportStatus;
  adminReply?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ReportSchema: Schema = new Schema<IReport>(
  {
    reportType: { type: String, enum: ['post', 'user', 'comment'], default: 'post', index: true },
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: false, index: true },
    reportedUserId: { type: Schema.Types.ObjectId, ref: 'User', required: false, index: true },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: false, index: true },
    reason: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    suggestedCorrectOption: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['pending', 'resolved', 'rejected'],
      default: 'pending',
      index: true,
    },
    adminReply: { type: String, default: '', trim: true },
    resolvedAt: { type: Date },
  },
  {
    timestamps: true,
  }
);

ReportSchema.index({ createdAt: -1 });

export const Report = mongoose.model<IReport>('Report', ReportSchema);
