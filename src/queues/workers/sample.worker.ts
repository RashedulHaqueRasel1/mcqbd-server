import { Worker, Job } from 'bullmq';
import { QUEUE_NAME } from '../sample.queue.js';
import { getRedisConnectionOptions } from '../../config/redis.config.js';
import { logger } from '../../utils/logger.js';

export const initSampleWorker = (): Worker => {
  const worker = new Worker(
    QUEUE_NAME,
    async (job: Job) => {
      logger.info(`Processing BullMQ background job #${job.id}: ${job.name}`);

      // Example job handler
      if (job.name === 'processQuizResult') {
        // High-concurrency async work processing logic
        const { userId, quizId, score } = job.data;
        logger.info(`Processed quiz score for User: ${userId}, Quiz: ${quizId}, Score: ${score}`);
      }

      return { processed: true, timestamp: new Date().toISOString() };
    },
    {
      connection: getRedisConnectionOptions(),
      concurrency: 10, // Handle up to 10 background jobs concurrently per worker instance
    }
  );

  worker.on('completed', (job: Job) => {
    logger.info(`Job #${job.id} completed successfully`);
  });

  worker.on('failed', (job: Job | undefined, err: Error) => {
    logger.error(`Job #${job?.id} failed with error: ${err.message}`);
  });

  worker.on('error', (err: Error) => {
    logger.warn(`BullMQ sampleWorker notice: ${err.message}`);
  });

  logger.info('BullMQ Worker instance registered');

  return worker;
};
