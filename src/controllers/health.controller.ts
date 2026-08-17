import { Request, Response, NextFunction } from 'express';
import { HealthService } from '../services/health.service.js';

export const checkHealth = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const healthData = await HealthService.getHealthStatus();

    const statusCode = healthData.status === 'ERROR' ? 503 : 200;

    res.status(statusCode).json({
      success: healthData.status !== 'ERROR',
      message: `MCQ BD Server is ${healthData.status.toLowerCase()}`,
      timestamp: new Date().toISOString(),
      data: healthData,
    });
  } catch (error) {
    next(error);
  }
};
