import mongoose, { Schema, Document } from 'mongoose';

export interface IVoter {
  userId: mongoose.Types.ObjectId;
  selectedOptionIndex: number;
  isCorrect: boolean;
  votedAt: Date;
}

export interface IPost extends Document {
  author: mongoose.Types.ObjectId;
  question: string;
  options: [string, string, string, string];
  correctOptionIndex: number;
  subject: string;
  explanation?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  suspensionReason?: string;
  isVerified: boolean;
  likesCount: number;
  commentsCount: number;
  savesCount: number;
  likes: mongoose.Types.ObjectId[];
  saves: mongoose.Types.ObjectId[];
  voters: IVoter[];
  isDeleted: boolean;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const VoterSchema = new Schema<IVoter>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    selectedOptionIndex: { type: Number, required: true },
    isCorrect: { type: Boolean, required: true },
    votedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const PostSchema: Schema = new Schema<IPost>(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    question: { type: String, required: true, trim: true },
    options: {
      type: [String],
      required: true,
      validate: [
        (val: string[]) => val.length === 4,
        'MCQ post must contain exactly 4 options',
      ],
    },
    correctOptionIndex: {
      type: Number,
      required: true,
      min: 0,
      max: 3,
    },
    subject: { type: String, required: true, trim: true, index: true },
    explanation: { type: String, trim: true, default: '' },
    difficulty: {
      type: String,
      enum: ['easy', 'medium', 'hard'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'suspended'],
      default: 'approved',
      index: true,
    },
    suspensionReason: { type: String, default: '' },
    isVerified: { type: Boolean, default: false },
    likesCount: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },
    savesCount: { type: Number, default: 0 },
    likes: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    saves: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    voters: [VoterSchema],
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
  },
  {
    timestamps: true,
  }
);

PostSchema.index({ createdAt: -1 });
PostSchema.index({ status: 1, isDeleted: 1, createdAt: -1 });
PostSchema.index({ author: 1, status: 1, isDeleted: 1, createdAt: -1 });

export const Post = mongoose.model<IPost>('Post', PostSchema);
