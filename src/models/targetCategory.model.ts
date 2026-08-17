import mongoose, { Document, Schema } from 'mongoose';

export interface ITargetCategory extends Document {
  name: string;
  slug: string;
  description: string;
  icon: string;
  isPopular: boolean;
  isLocked: boolean;
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TargetCategorySchema: Schema = new Schema<ITargetCategory>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, default: '' },
    icon: { type: String, default: 'library-outline' },
    isPopular: { type: Boolean, default: false },
    isLocked: { type: Boolean, default: false },
    order: { type: Number, default: 0, index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
  }
);

// High-concurrency index for listing active target categories ordered
TargetCategorySchema.index({ isActive: 1, order: 1 });

export const TargetCategory = mongoose.model<ITargetCategory>('TargetCategory', TargetCategorySchema);
