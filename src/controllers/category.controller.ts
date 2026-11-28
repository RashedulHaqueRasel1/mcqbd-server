import { Request, Response, NextFunction } from 'express';
import { CategoryService } from '../services/category.service.js';

export const getCategories = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const categories = await CategoryService.getActiveCategories();
    res.status(200).json({
      success: true,
      message: 'Active target categories fetched successfully',
      data: categories,
    });
  } catch (error) {
    next(error);
  }
};

export const getBatches = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const categoryId = req.params.categoryId as string;
    const batches = await CategoryService.getBatchesByCategory(categoryId);
    res.status(200).json({
      success: true,
      message: 'Batches fetched successfully for category',
      data: batches,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllBatches = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const batches = await CategoryService.getAllBatches();
    res.status(200).json({
      success: true,
      message: 'All batches fetched successfully',
      data: batches,
    });
  } catch (error) {
    next(error);
  }
};

export const createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const category = await CategoryService.createCategory(req.body);
    res.status(201).json({
      success: true,
      message: 'Target Category created successfully by Admin',
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

export const updateCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const category = await CategoryService.updateCategory(id, req.body);
    res.status(200).json({
      success: true,
      message: 'Target Category updated successfully by Admin',
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

export const createBatch = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const batch = await CategoryService.createBatch(req.body);
    res.status(201).json({
      success: true,
      message: 'Batch created successfully by Admin',
      data: batch,
    });
  } catch (error) {
    next(error);
  }
};

export const updateBatch = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const batch = await CategoryService.updateBatch(id, req.body);
    res.status(200).json({
      success: true,
      message: 'Batch updated successfully by Admin',
      data: batch,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    await CategoryService.deleteCategory(id);
    res.status(200).json({
      success: true,
      message: 'Target Category deleted successfully by Admin',
    });
  } catch (error) {
    next(error);
  }
};

export const deleteBatch = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    await CategoryService.deleteBatch(id);
    res.status(200).json({
      success: true,
      message: 'Batch deleted successfully by Admin',
    });
  } catch (error) {
    next(error);
  }
};
