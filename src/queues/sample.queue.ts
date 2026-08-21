import { Queue } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config.js';
import { logger } from '../utils/logger.js';

export const QUEUE_NAME = 'mcqbd-task-queue';

export const taskQueue = new Queue(QUEUE_NAME, {
  connection: getRedisConnectionOptions(),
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

taskQueue.on('error', (err) => {
  logger.warn(`BullMQ taskQueue notice: ${err.message}`);
});

logger.info(`BullMQ Queue initialized: ${QUEUE_NAME}`);
