import { Queue } from 'bullmq';
import { ENV } from '../config/env.config.js';
import { logger } from '../utils/logger.js';

export const VOTE_QUEUE_NAME = 'mcqbd-vote-batch-queue';

export interface IVoteBatchJobData {
  trigger: 'batch_drain' | 'scheduled';
  timestamp: string;
}

export const voteQueue = new Queue<IVoteBatchJobData>(VOTE_QUEUE_NAME, {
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
    removeOnComplete: 50,
    removeOnFail: 200,
  },
});

logger.info(`BullMQ Vote Queue initialized: ${VOTE_QUEUE_NAME}`);
