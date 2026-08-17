import { Router } from 'express';
import { getCategories, getBatches } from '../controllers/category.controller.js';

const router = Router();

router.get('/', getCategories);
router.get('/:categoryId/batches', getBatches);

export default router;
