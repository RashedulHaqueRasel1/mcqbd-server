import mongoose, { Document, Schema } from 'mongoose';

export type BannerType = 'image' | 'text';

export interface IBanner extends Document {
  type: BannerType;
  /** Heading of a text slide; for an image slide only a label shown in the admin panel */
  title: string;
  imageUrl: string;
  /** Text slide: small label above the title */
  tag: string;
  subtitle: string;
  /** Text slide: Ionicons name used by the mobile app */
  icon: string;
  /** Text slide: card colour (#RRGGBB) */
  backgroundColor: string;
  /** App path ("/leaderboard") or web link; empty = not tappable */
  targetRoute: string;
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const BannerSchema: Schema = new Schema<IBanner>(
  {
    // Banners saved before this field existed were all image banners
    type: { type: String, enum: ['image', 'text'], default: 'image' },
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [80, 'Title can be at most 80 characters'],
      required: [
        function (this: IBanner) {
          return this.type === 'text';
        },
        'A text slide needs a title',
      ],
    },
    imageUrl: {
      type: String,
      trim: true,
      default: '',
      required: [
        function (this: IBanner) {
          return this.type === 'image';
        },
        'An image slide needs an image',
      ],
      match: [/^(https?:\/\/|data:image\/)/i, 'Image must be an uploaded file or an http(s) link'],
    },
    tag: { type: String, trim: true, default: '', maxlength: [30, 'Tag can be at most 30 characters'] },
    subtitle: { type: String, trim: true, default: '', maxlength: [120, 'Subtitle can be at most 120 characters'] },
    icon: { type: String, trim: true, default: 'megaphone' },
    backgroundColor: {
      type: String,
      trim: true,
      default: '#15803D',
      match: [/^#[0-9a-f]{6}$/i, 'Colour must look like #15803D'],
    },
    targetRoute: {
      type: String,
      trim: true,
      default: '',
      match: [/^(\/(?!\/)|https?:\/\/)/i, 'Link must start with "/" (app page) or "http(s)://"'],
    },
    order: { type: Number, default: 0, index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
  }
);

BannerSchema.index({ isActive: 1, order: 1 });

export const Banner = mongoose.model<IBanner>('Banner', BannerSchema);
