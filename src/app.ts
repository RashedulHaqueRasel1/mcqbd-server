import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ENV } from './config/env.config.js';
import { globalRateLimiter } from './middlewares/rateLimiter.middleware.js';
import { notFoundHandler } from './middlewares/notFound.middleware.js';
import { errorHandler } from './middlewares/errorHandler.middleware.js';
import apiRoutes from './routes/index.js';
import docsRoutes from './routes/docs.routes.js';

export const createApp = (): Application => {
  const app = express();

  // 1. Core Security Middlewares
  app.use(
    helmet({
      contentSecurityPolicy: false, // Disabled for Scalar UI script loading
    })
  );

  app.use(
    cors({
      origin: ENV.CORS_ORIGIN,
      credentials: true,
    })
  );

  // 2. Request Parsing & Payload Limits (Protect against payload flooding)
  app.use(express.json({ limit: '10kb' }));
  app.use(express.urlencoded({ extended: true, limit: '10kb' }));

  // 3. Global Rate Limiter (Redis backed - 429 Too Many Requests)
  app.use(globalRateLimiter);

  // 4. Scalar API Documentation Route (/reference)
  app.use('/reference', docsRoutes);

  // 5. Main API Routes (/api/v1)
  app.use('/api/v1', apiRoutes);

  // Root welcome route
  app.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      message: 'Welcome to MCQ BD Backend Server API',
      documentation: '/reference',
      healthCheck: '/api/v1/health',
    });
  });

  // Handle browser favicon requests silently
  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  // 6. 404 Not Found & Centralized Error Handlers
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
