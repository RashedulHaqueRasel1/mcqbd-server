import { Queue } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config.js';
import { logger } from '../utils/logger.js';

export const VOTE_QUEUE_NAME = 'mcqbd-vote-batch-queue';

export interface IVoteBatchJobData {
  trigger: 'batch_drain' | 'scheduled';
  timestamp: string;
}

export const voteQueue = new Queue<IVoteBatchJobData>(VOTE_QUEUE_NAME, {
  connection: getRedisConnectionOptions(),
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

voteQueue.on('error', (err) => {
  logger.warn(`BullMQ voteQueue notice: ${err.message}`);
});

logger.info(`BullMQ Vote Queue initialized: ${VOTE_QUEUE_NAME}`);
