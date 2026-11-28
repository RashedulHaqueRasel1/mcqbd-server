import { Request, Response, NextFunction } from 'express';
import { RestrictionType } from '../models/restriction.model.js';
import { RestrictionService } from '../services/restriction.service.js';
import { AuthenticatedRequest } from './auth.middleware.js';

/** Place after the auth middleware: refuses the request if the user is banned from this action */
export const restrict =
  (type: RestrictionType, exempt?: (req: Request) => boolean) =>
  async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (req.user && !exempt?.(req)) await RestrictionService.assertAllowed(req.user.userId, type);
      next();
    } catch (error) {
      next(error);
    }
  };
