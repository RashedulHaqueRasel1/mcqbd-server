import mongoose, { Schema, Document } from 'mongoose';

export interface IComment extends Document {
  postId: mongoose.Types.ObjectId;
  author: mongoose.Types.ObjectId;
  text: string;
  parentCommentId?: mongoose.Types.ObjectId;
  replyToUser?: string;
  likes: mongoose.Types.ObjectId[];
  likesCount: number;
  dislikes: mongoose.Types.ObjectId[];
  dislikesCount: number;
  /** Taken out of sight by an admin; its replies go with it */
  isHidden?: boolean;
  hiddenReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const CommentSchema: Schema = new Schema<IComment>(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: true, index: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    text: { type: String, required: true, trim: true },
    parentCommentId: { type: Schema.Types.ObjectId, ref: 'Comment', default: null, index: true },
    replyToUser: { type: String, default: '' },
    likes: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    likesCount: { type: Number, default: 0 },
    dislikes: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    dislikesCount: { type: Number, default: 0 },
    isHidden: { type: Boolean, default: false },
    // Only for admins
    hiddenReason: { type: String, default: '', select: false },
  },
  {
    timestamps: true,
  }
);

CommentSchema.index({ postId: 1, createdAt: -1 });

export const Comment = mongoose.model<IComment>('Comment', CommentSchema);
