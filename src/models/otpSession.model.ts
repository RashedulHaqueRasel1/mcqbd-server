import mongoose, { Document, Schema } from 'mongoose';

export interface IOtpSession extends Document {
  mobile: string;
  code: string;
  purpose: 'register' | 'forgot_password';
  isVerified: boolean;
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OtpSessionSchema: Schema = new Schema<IOtpSession>(
  {
    mobile: { type: String, required: true, trim: true, index: true },
    code: { type: String, required: true },
    purpose: { type: String, enum: ['register', 'forgot_password'], required: true },
    isVerified: { type: Boolean, default: false },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, expires: 0 }, // TTL index auto-deletes expired OTPs
  },
  {
    timestamps: true,
  }
);

// High-concurrency compound index for quick mobile OTP lookup
OtpSessionSchema.index({ mobile: 1, purpose: 1, isVerified: 1 });

export const OtpSession = mongoose.model<IOtpSession>('OtpSession', OtpSessionSchema);
