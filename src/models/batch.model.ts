import mongoose, { Document, Schema } from 'mongoose';

export interface IBatch extends Document {
  targetCategoryId: mongoose.Types.ObjectId;
  batchSlug: string;
  title: string;
  year: string;
  description: string;
  badge?: string;
  icon: string;
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const BatchSchema: Schema = new Schema<IBatch>(
  {
    targetCategoryId: {
      type: Schema.Types.ObjectId,
      ref: 'TargetCategory',
      required: true,
      index: true,
    },
    batchSlug: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    year: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    badge: { type: String, default: '' },
    icon: { type: String, default: 'school-outline' },
    order: { type: Number, default: 0, index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
  }
);

// High-concurrency compound index for fast querying batches per target category
BatchSchema.index({ targetCategoryId: 1, isActive: 1, order: 1 });

export const Batch = mongoose.model<IBatch>('Batch', BatchSchema);
