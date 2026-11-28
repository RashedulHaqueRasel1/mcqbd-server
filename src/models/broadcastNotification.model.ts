import mongoose, { Document, Schema } from 'mongoose';

export interface IBroadcastNotification extends Document {
  title: string;
  body: string;
  targetAudience: string;
  targetRoute?: string;
  recipientCount: number;
  status: 'sent' | 'failed';
  createdAt: Date;
  updatedAt: Date;
}

const BroadcastNotificationSchema: Schema = new Schema<IBroadcastNotification>(
  {
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    targetAudience: { type: String, default: 'all', index: true },
    targetRoute: { type: String, default: '' },
    recipientCount: { type: Number, default: 0 },
    status: { type: String, enum: ['sent', 'failed'], default: 'sent' },
  },
  {
    timestamps: true,
  }
);

BroadcastNotificationSchema.index({ createdAt: -1 });

export const BroadcastNotification = mongoose.model<IBroadcastNotification>(
  'BroadcastNotification',
  BroadcastNotificationSchema
);

