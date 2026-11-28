import mongoose, { Document, Schema } from 'mongoose';

export interface IPointTransaction extends Document {
  user: mongoose.Types.ObjectId;
  title: string;
  category: string;
  amount: number; // Positive for earned, negative for deducted
  type: 'earn' | 'deduct';
  description: string;
  referenceId?: string;
  iconName?: string;
  /** Admin who added or removed these points by hand */
  adjustedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PointTransactionSchema: Schema = new Schema<IPointTransaction>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    type: { type: String, enum: ['earn', 'deduct'], required: true, index: true },
    description: { type: String, default: '' },
    referenceId: { type: String, default: '' },
    iconName: { type: String, default: 'star' },
    adjustedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
  }
);

PointTransactionSchema.index({ user: 1, createdAt: -1 });

export const PointTransaction = mongoose.model<IPointTransaction>(
  'PointTransaction',
  PointTransactionSchema
);
