import { v2 as cloudinary } from 'cloudinary';
import { ENV } from '../config/env.config.js';
import { logger } from '../utils/logger.js';

cloudinary.config({
  cloud_name: ENV.CLOUDINARY_CLOUD_NAME,
  api_key: ENV.CLOUDINARY_API_KEY,
  api_secret: ENV.CLOUDINARY_API_SECRET,
});

export class CloudinaryService {
  /**
   * Upload an image (Base64 data URI, local path, or remote URL) to Cloudinary
   * @param fileOrDataUri Image data URI or file path
   * @param folder Target folder in Cloudinary (e.g. 'mcqbd/sources', 'mcqbd/banners')
   * @returns Secure URL string (https://res.cloudinary.com/...)
   */
  static async uploadImage(fileOrDataUri: string, folder = 'mcqbd/uploads'): Promise<string> {
    if (!fileOrDataUri || typeof fileOrDataUri !== 'string') return '';
    const trimmed = fileOrDataUri.trim();

    // If it is already a remote URL, return it directly
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }

    try {
      const res = await cloudinary.uploader.upload(trimmed, {
        folder,
        resource_type: 'image',
      });
      logger.info(`[Cloudinary] Image uploaded successfully: ${res.secure_url}`);
      return res.secure_url;
    } catch (error: any) {
      logger.error(`[Cloudinary] Upload error: ${error?.message || error}`);
      throw new Error(`Cloudinary upload failed: ${error?.message || 'Unknown error'}`);
    }
  }

  /**
   * Delete an image from Cloudinary by public ID or URL
   */
  static async deleteImage(publicIdOrUrl: string): Promise<void> {
    if (!publicIdOrUrl) return;
    try {
      let publicId = publicIdOrUrl;
      if (publicIdOrUrl.includes('cloudinary.com')) {
        const matches = publicIdOrUrl.match(/\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-zA-Z0-9]+)?$/);
        if (matches && matches[1]) {
          publicId = matches[1];
        }
      }
      await cloudinary.uploader.destroy(publicId);
      logger.info(`[Cloudinary] Asset deleted: ${publicId}`);
    } catch (err) {
      logger.warn(`[Cloudinary] Delete failed: ${err}`);
    }
  }
}
