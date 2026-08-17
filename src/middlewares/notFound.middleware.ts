import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError.js';

export const notFoundHandler = (req: Request, _res: Response, next: NextFunction): void => {
  next(new AppError(`Cannot find requested route ${req.originalUrl} on this server`, 404));
};
