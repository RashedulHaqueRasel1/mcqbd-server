import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Banner, IBanner } from '../models/banner.model.js';
import { BannerSetting } from '../models/bannerSetting.model.js';
import { CloudinaryService } from '../services/cloudinary.service.js';
import { AppError } from '../utils/appError.js';

const EDITABLE_FIELDS = [
  'type',
  'title',
  'imageUrl',
  'tag',
  'subtitle',
  'icon',
  'backgroundColor',
  'targetRoute',
  'order',
  'isActive',
] as const;

const SLIDE_SORT = { order: 1, createdAt: -1 } as const;

const pickBannerFields = (body: Record<string, unknown> = {}) =>
  Object.fromEntries(EDITABLE_FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));

// lean() skips schema defaults, so older banners have no type
const withType = <T extends { type?: string }>(banner: T) => ({ ...banner, type: banner.type || 'image' });

const getSettings = async () => {
  const saved = await BannerSetting.findOne({ key: 'home' }).lean();
  return {
    isEnabled: saved?.isEnabled ?? true,
    autoPlaySeconds: saved?.autoPlaySeconds ?? 5,
  };
};

/** Bad input should answer 400 with a readable message, not 500 */
const toHttpError = (error: unknown) => {
  if (error instanceof mongoose.Error.ValidationError) {
    return new AppError(
      Object.values(error.errors)
        .map((e) => e.message)
        .join(', '),
      400
    );
  }
  if (error instanceof mongoose.Error.CastError) {
    return new AppError(`Invalid value for ${error.path}`, 400);
  }
  return error;
};

/** Validates first, so a rejected banner never leaves an unused image on Cloudinary */
const uploadImageAndSave = async (banner: IBanner) => {
  if (banner.type === 'text' && banner.imageUrl?.startsWith('data:')) banner.imageUrl = '';
  await banner.validate();
  if (banner.imageUrl.startsWith('data:image/')) {
    banner.imageUrl = await CloudinaryService.uploadImage(banner.imageUrl, 'mcqbd/banners');
  }
  await banner.save();
};

// ==========================================
// Public (mobile app)
// ==========================================
export const getPublicBanners = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const settings = await getSettings();
    const banners = settings.isEnabled ? await Banner.find({ isActive: true }).sort(SLIDE_SORT).lean() : [];
    res.status(200).json({
      success: true,
      message: 'Banners fetched successfully',
      data: banners.map(withType),
      settings,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// Admin
// ==========================================
export const getAdminBanners = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const [banners, settings] = await Promise.all([Banner.find().sort(SLIDE_SORT).lean(), getSettings()]);
    res.status(200).json({
      success: true,
      message: 'Banners fetched successfully',
      data: banners.map(withType),
      settings,
    });
  } catch (error) {
    next(error);
  }
};

export const createAdminBanner = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const banner = new Banner(pickBannerFields(req.body));
    await uploadImageAndSave(banner);
    res.status(201).json({
      success: true,
      message: 'Banner created successfully',
      data: banner,
    });
  } catch (error) {
    next(toHttpError(error));
  }
};

export const updateAdminBanner = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const banner = await Banner.findById(req.params.id);
    if (!banner) {
      res.status(404).json({ success: false, message: 'Banner not found' });
      return;
    }
    banner.set(pickBannerFields(req.body));
    await uploadImageAndSave(banner);
    res.status(200).json({
      success: true,
      message: 'Banner updated successfully',
      data: banner,
    });
  } catch (error) {
    next(toHttpError(error));
  }
};

export const deleteAdminBanner = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const banner = await Banner.findByIdAndDelete(id);
    if (!banner) {
      res.status(404).json({ success: false, message: 'Banner not found' });
      return;
    }
    res.status(200).json({
      success: true,
      message: 'Banner deleted successfully',
      data: { id },
    });
  } catch (error) {
    next(toHttpError(error));
  }
};

export const updateAdminBannerSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { isEnabled, autoPlaySeconds } = req.body ?? {};
    const settings =
      (await BannerSetting.findOne({ key: 'home' })) ?? new BannerSetting({ key: 'home' });
    if (isEnabled !== undefined) settings.isEnabled = isEnabled;
    if (autoPlaySeconds !== undefined) settings.autoPlaySeconds = autoPlaySeconds;
    await settings.save();
    res.status(200).json({
      success: true,
      message: 'Banner settings updated successfully',
      data: { isEnabled: settings.isEnabled, autoPlaySeconds: settings.autoPlaySeconds },
    });
  } catch (error) {
    next(toHttpError(error));
  }
};
