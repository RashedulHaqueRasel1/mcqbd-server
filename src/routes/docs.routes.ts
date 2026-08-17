import { Router } from 'express';
import { apiReference } from '@scalar/express-api-reference';
import { openApiSpec } from '../config/openapi.config.js';

const router = Router();

// Serve Scalar API Reference UI at /reference
router.use(
  '/',
  apiReference({
    spec: {
      content: openApiSpec,
    },
    theme: 'purple',
    pageTitle: 'MCQ BD Server API Reference',
  })
);

export default router;
