import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError.js';
import { verifyAccessToken, JwtUserPayload } from '../utils/jwt.util.js';
import { RestrictionService } from '../services/restriction.service.js';

export interface AuthenticatedRequest extends Request {
  user?: JwtUserPayload;
}

export const authenticateToken = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required. Please log in.', 401));
  }

  const token = authHeader.split(' ')[1];
  let decoded: JwtUserPayload;
  try {
    decoded = verifyAccessToken(token);
  } catch (error) {
    return next(new AppError('Invalid or expired authentication token.', 401));
  }
  try {
    // A login ban also ends sessions that were already open
    await RestrictionService.assertAllowed(decoded.userId, 'login');
    req.user = decoded;
    next();
  } catch (error) {
    next(error);
  }
};

export const optionalAuth = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = verifyAccessToken(token);
      // Someone banned from logging in browses as a visitor
      if (!(await RestrictionService.find(decoded.userId, 'login'))) req.user = decoded;
    } catch (error) {
      // Ignore token verification errors for optional authentication
    }
  }
  next();
};

export const restrictTo = (...roles: string[]) => {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError('Access denied. You do not have permission for this resource.', 403));
    }
    next();
  };
};
