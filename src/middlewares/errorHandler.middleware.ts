import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';
import { ENV } from '../config/env.config.js';

export const errorHandler = (
  err: Error | AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const message = err.message || 'Internal Server Error';

  logger.error({ err, stack: err.stack }, `[HTTP Error ${statusCode}]: ${message}`);

  res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    ...(err instanceof AppError && err.code && { code: err.code, details: err.details }),
    ...(ENV.NODE_ENV === 'development' && { stack: err.stack }),
  });
};
