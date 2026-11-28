import { Router, Response, NextFunction } from 'express';
import { AuthenticatedRequest, optionalAuth } from '../middlewares/auth.middleware.js';
import { SearchService } from '../services/search.service.js';

const router = Router();

// Anyone can search; a signed-in student also sees which sets they have unlocked
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const data = await SearchService.search(req.query, req.user?.userId);
    res.status(200).json({ success: true, message: 'Search results fetched', data });
  } catch (error) {
    next(error);
  }
});

export default router;
