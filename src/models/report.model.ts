import mongoose, { Schema, Document } from 'mongoose';

export type ReportType = 'post' | 'user' | 'comment' | 'support' | 'exam_question';
export type ReportStatus = 'pending' | 'resolved' | 'rejected' | 'open' | 'in_progress';

export interface IReport extends Document {
  reportType: ReportType;
  postId?: mongoose.Types.ObjectId;
  /** The exam question, when reportType is "exam_question" */
  questionId?: mongoose.Types.ObjectId;
  /** Each decision an admin made on this report, oldest first */
  history?: { status: ReportStatus; reply?: string; by?: mongoose.Types.ObjectId; at: Date }[];
  reportedUserId?: mongoose.Types.ObjectId;
  reporterId: mongoose.Types.ObjectId;
  authorId?: mongoose.Types.ObjectId;
  subject?: string;
  rating?: number;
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
    reportType: {
      type: String,
      enum: ['post', 'user', 'comment', 'support', 'exam_question'],
      default: 'post',
      index: true,
    },
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: false, index: true },
    questionId: { type: Schema.Types.ObjectId, ref: 'ExamQuestion', required: false, index: true },
    history: {
      type: [
        {
          _id: false,
          status: { type: String, required: true },
          reply: { type: String, default: '' },
          by: { type: Schema.Types.ObjectId, ref: 'User' },
          at: { type: Date, default: Date.now },
        },
      ],
      select: false,
      default: undefined,
    },
    reportedUserId: { type: Schema.Types.ObjectId, ref: 'User', required: false, index: true },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: false, index: true },
    subject: { type: String, default: '', trim: true },
    rating: { type: Number, min: 1, max: 5 },
    reason: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    suggestedCorrectOption: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['pending', 'resolved', 'rejected', 'open', 'in_progress'],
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
