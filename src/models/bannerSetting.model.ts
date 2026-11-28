import mongoose, { Document, Schema } from 'mongoose';

/** Settings of the app's home banner. There is only ever one document. */
export interface IBannerSetting extends Document {
  key: string;
  /** false hides the whole banner in the app */
  isEnabled: boolean;
  /** Seconds between automatic slides; 0 turns auto sliding off */
  autoPlaySeconds: number;
}

const BannerSettingSchema: Schema = new Schema<IBannerSetting>(
  {
    key: { type: String, required: true, unique: true, default: 'home' },
    isEnabled: { type: Boolean, default: true },
    autoPlaySeconds: {
      type: Number,
      default: 5,
      validate: {
        validator: (v: number) => v === 0 || (v >= 2 && v <= 60),
        message: 'Auto slide time must be 0 (off) or between 2 and 60 seconds',
      },
    },
  },
  {
    timestamps: true,
  }
);

export const BannerSetting = mongoose.model<IBannerSetting>('BannerSetting', BannerSettingSchema);
