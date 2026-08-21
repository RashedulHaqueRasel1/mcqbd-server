import { Redis, RedisOptions } from 'ioredis';
import { ENV } from './env.config.js';
import { logger } from '../utils/logger.js';

export const getRedisConnectionOptions = (): RedisOptions => {
  if (ENV.REDIS_URL) {
    return {
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy(times: number) {
        return Math.min(times * 1000, 5000);
      },
    };
  }
  return {
    host: ENV.REDIS_HOST,
    port: ENV.REDIS_PORT,
    password: ENV.REDIS_PASSWORD,
    maxRetriesPerRequest: null,
    enableOfflineQueue: false,
    lazyConnect: true,
    retryStrategy(times: number) {
      return Math.min(times * 1000, 5000);
    },
  };
};

export const redisClient = ENV.REDIS_URL
  ? new Redis(ENV.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 1000, 5000),
    })
  : new Redis({
      host: ENV.REDIS_HOST,
      port: ENV.REDIS_PORT,
      password: ENV.REDIS_PASSWORD,
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 1000, 5000),
    });

redisClient.on('connect', () => {
  logger.info('Redis client connecting...');
});

redisClient.on('ready', () => {
  logger.info('Redis client connected and ready');
});

redisClient.on('error', (err) => {
  logger.warn(`Redis connection notice: ${err.message}`);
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
