import { Redis } from 'ioredis';
import { ENV } from './env.config.js';
import { logger } from '../utils/logger.js';

export const redisClient = new Redis({
  host: ENV.REDIS_HOST,
  port: ENV.REDIS_PORT,
  password: ENV.REDIS_PASSWORD,
  lazyConnect: true,
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    const delay = Math.min(times * 200, 2000);
    return delay;
  },
});

redisClient.on('connect', () => {
  logger.info('Redis client connecting...');
});

redisClient.on('ready', () => {
  logger.info('Redis client connected and ready');
});

redisClient.on('error', (err) => {
  logger.error(`Redis connection error: ${err.message}`);
});

export const connectRedis = async (): Promise<void> => {
  try {
    if (redisClient.status === 'wait') {
      await redisClient.connect();
    }
  } catch (error) {
    logger.warn(`Redis failed to connect on boot: ${(error as Error).message}. Rate limiting/caching will fallback gracefully.`);
  }
};

export const disconnectRedis = async (): Promise<void> => {
  try {
    if (redisClient.status !== 'end') {
      await redisClient.quit();
      logger.info('Redis client disconnected cleanly');
    }
  } catch (error) {
    logger.error(`Error disconnecting Redis: ${(error as Error).message}`);
  }
};
