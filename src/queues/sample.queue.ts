import { Queue } from 'bullmq';
import { ENV } from '../config/env.config.js';
import { logger } from '../utils/logger.js';

export const QUEUE_NAME = 'mcqbd-task-queue';

export const taskQueue = new Queue(QUEUE_NAME, {
  connection: {
    host: ENV.REDIS_HOST,
    port: ENV.REDIS_PORT,
    password: ENV.REDIS_PASSWORD,
  },
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    removeOnComplete: 100, // Keep last 100 completed jobs
    removeOnFail: 500,     // Keep last 500 failed jobs for debugging
  },
});

logger.info(`BullMQ Queue initialized: ${QUEUE_NAME}`);
