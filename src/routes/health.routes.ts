import { Router } from 'express';
import { checkHealth } from '../controllers/health.controller.js';

const router = Router();

/**
 * @route   GET /api/v1/health
 * @desc    Health check API endpoint
 * @access  Public
 */
router.get('/', checkHealth);

export default router;
