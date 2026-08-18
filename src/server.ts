import { createApp } from './app.js';
import { ENV } from './config/env.config.js';
import { connectDB, disconnectDB } from './config/db.config.js';
import { connectRedis, disconnectRedis } from './config/redis.config.js';
import { initSampleWorker } from './queues/workers/sample.worker.js';
import { logger } from './utils/logger.js';

import http from 'http';
import { socketService } from './socket/socket.service.js';

const startServer = async () => {
  logger.info('Starting MCQ BD Backend Server initialization...');

  // 1. Connect to Database & Cache Services
  await connectDB();
  await connectRedis();

  // 2. Initialize Background Worker System
  const worker = initSampleWorker();

  // 3. Create Express Application & HTTP Server
  const app = createApp();
  const server = http.createServer(app);

  // 4. Initialize Socket.io Server
  socketService.init(server);

  // 5. Start HTTP & Socket Server
  server.listen(ENV.PORT, () => {
    logger.info(`=======================================================`);
    logger.info(`🚀 MCQ BD Server running in [${ENV.NODE_ENV}] mode`);
    logger.info(`🌐 HTTP & Socket Server: http://localhost:${ENV.PORT}`);
    logger.info(`📜 Scalar API Docs: http://localhost:${ENV.PORT}/reference`);
    logger.info(`🩺 Health Check: http://localhost:${ENV.PORT}/api/v1/health`);
    logger.info(`=======================================================`);
  });

  // 5. Graceful Shutdown Handlers (For Render, Kubernetes, AWS)
  const shutdownGracefully = async (signal: string) => {
    logger.warn(`Received ${signal} signal. Initiating graceful shutdown...`);

    // Stop accepting new HTTP requests
    server.close(async () => {
      logger.info('HTTP server stopped accepting new incoming requests.');

      try {
        // Close worker
        await worker.close();
        logger.info('BullMQ Worker closed.');

        // Close Redis & Database pools
        await disconnectRedis();
        await disconnectDB();

        logger.info('All database & cache connection pools cleanly terminated.');
        process.exit(0);
      } catch (error) {
        logger.error(`Error during graceful shutdown: ${(error as Error).message}`);
        process.exit(1);
      }
    });

    // Force shutdown after 10 seconds if stuck
    setTimeout(() => {
      logger.error('Forced shutdown due to timeout');
      process.exit(1);
    }, 10000);
  };

  process.on('SIGTERM', () => shutdownGracefully('SIGTERM'));
  process.on('SIGINT', () => shutdownGracefully('SIGINT'));
};

startServer().catch((err) => {
  logger.error(`Fatal error starting MCQ BD Server: ${err.message}`);
  process.exit(1);
});
