import { Router } from 'express';
import { getCategories, getBatches, getAllBatches } from '../controllers/category.controller.js';

const router = Router();

router.get('/', getCategories);
router.get('/batches', getAllBatches);
router.get('/:categoryId/batches', getBatches);

export default router;
