import { TargetCategory, ITargetCategory } from '../models/targetCategory.model.js';
import { Batch, IBatch } from '../models/batch.model.js';
import { redisClient } from '../config/redis.config.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/appError.js';
import mongoose from 'mongoose';

const CACHE_TTL_SECONDS = 3600; // 1 hour Redis cache for categories & batches

export class CategoryService {
  /**
   * Fetch all active target categories (Redis cached for 100k+ concurrent users)
   */
  static async getActiveCategories(): Promise<ITargetCategory[]> {
    const cacheKey = 'categories:active';
    try {
      if (redisClient.status === 'ready') {
        const cachedData = await redisClient.get(cacheKey);
        if (cachedData) {
          return JSON.parse(cachedData);
        }
      }
    } catch (err) {
      logger.warn(`Redis get failed: ${(err as Error).message}`);
    }

    const categories = await TargetCategory.find({ isActive: true }).sort({ order: 1 }).lean();

    try {
      if (redisClient.status === 'ready' && categories.length > 0) {
        await redisClient.set(cacheKey, JSON.stringify(categories), 'EX', CACHE_TTL_SECONDS);
      }
    } catch (err) {
      logger.warn(`Redis set failed: ${(err as Error).message}`);
    }

    return categories as any;
  }

  /**
   * Fetch batches for a given category (Redis cached)
   */
  static async getBatchesByCategory(categoryIdOrSlug: string): Promise<IBatch[]> {
    const cacheKey = `batches:category:${categoryIdOrSlug}`;
    try {
      if (redisClient.status === 'ready') {
        const cachedData = await redisClient.get(cacheKey);
        if (cachedData) {
          return JSON.parse(cachedData);
        }
      }
    } catch (err) {
      logger.warn(`Redis get failed: ${(err as Error).message}`);
    }

    let categoryId = categoryIdOrSlug;
    if (!mongoose.Types.ObjectId.isValid(categoryIdOrSlug)) {
      const category = await TargetCategory.findOne({ slug: categoryIdOrSlug.toLowerCase() });
      if (!category) {
        throw new AppError('Target Category not found', 404);
      }
      categoryId = (category._id as mongoose.Types.ObjectId).toString();
    }

    let batches = await Batch.find({ targetCategoryId: categoryId, isActive: true })
      .sort({ order: 1 })
      .lean();

    if (batches.length === 0) {
      batches = await Batch.find({ isActive: true })
        .sort({ order: 1 })
        .lean();
    }

    try {
      if (redisClient.status === 'ready' && batches.length > 0) {
        await redisClient.set(cacheKey, JSON.stringify(batches), 'EX', CACHE_TTL_SECONDS);
      }
    } catch (err) {
      logger.warn(`Redis set failed: ${(err as Error).message}`);
    }

    return batches as any;
  }

  /**
   * Fetch all batches (admin / global list)
   */
  static async getAllBatches(): Promise<IBatch[]> {
    return Batch.find().populate('targetCategoryId', 'name slug').sort({ order: 1, createdAt: -1 }).lean() as any;
  }

  /**
   * ADMIN: Create new Target Category
   */
  static async createCategory(categoryData: Partial<ITargetCategory>): Promise<ITargetCategory> {
    const existing = await TargetCategory.findOne({ slug: categoryData.slug });
    if (existing) {
      throw new AppError('Target category with this slug already exists', 400);
    }
    const category = await TargetCategory.create(categoryData);
    await this.clearCategoryCache();
    return category;
  }

  /**
   * ADMIN: Update Target Category
   */
  static async updateCategory(id: string, updateData: Partial<ITargetCategory>): Promise<ITargetCategory> {
    const category = await TargetCategory.findByIdAndUpdate(id, updateData, { new: true });
    if (!category) {
      throw new AppError('Target Category not found', 404);
    }
    await this.clearCategoryCache();
    return category;
  }

  /**
   * ADMIN: Create new Batch
   */
  static async createBatch(batchData: Partial<IBatch>): Promise<IBatch> {
    const batch = await Batch.create(batchData);
    await this.clearCategoryCache();
    return batch;
  }

  /**
   * ADMIN: Update Batch
   */
  static async updateBatch(id: string, updateData: Partial<IBatch>): Promise<IBatch> {
    const batch = await Batch.findByIdAndUpdate(id, updateData, { new: true });
    if (!batch) {
      throw new AppError('Batch not found', 404);
    }
    await this.clearCategoryCache();
    return batch;
  }

  /**
   * ADMIN: Delete Target Category
   */
  static async deleteCategory(id: string): Promise<void> {
    const category = await TargetCategory.findByIdAndDelete(id);
    if (!category) {
      throw new AppError('Target Category not found', 404);
    }
    await this.clearCategoryCache();
  }

  /**
   * ADMIN: Delete Batch
   */
  static async deleteBatch(id: string): Promise<void> {
    const batch = await Batch.findByIdAndDelete(id);
    if (!batch) {
      throw new AppError('Batch not found', 404);
    }
    await this.clearCategoryCache();
  }

  /**
   * Invalidate Redis category/batch cache
   */
  private static async clearCategoryCache(): Promise<void> {
    try {
      if (redisClient.status === 'ready') {
        const keys = await redisClient.keys('batches:*');
        if (keys.length > 0) {
          await redisClient.del(...keys);
        }
        await redisClient.del('categories:active');
      }
    } catch (err) {
      logger.warn(`Redis cache clear failed: ${(err as Error).message}`);
    }
  }
}
