import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redisClient } from '../config/redis.config.js';
import { ENV } from '../config/env.config.js';

// Dynamically use RedisStore only if Redis is active/connected, otherwise default to express-rate-limit MemoryStore
const getRateLimitStore = () => {
  if (redisClient.status === 'ready' || redisClient.status === 'connect') {
    try {
      return new RedisStore({
        // @ts-expect-error ioredis sendCommand compatibility with rate-limit-redis
        sendCommand: (...args: string[]) => redisClient.call(...args),
      });
    } catch {
      return undefined;
    }
  }
  return undefined;
};

export const globalRateLimiter = rateLimit({
  windowMs: ENV.RATE_LIMIT_WINDOW_MS,
  max: ENV.NODE_ENV === 'development' ? 10000 : ENV.RATE_LIMIT_MAX_REQUESTS,
  skip: () => ENV.NODE_ENV === 'development',
  standardHeaders: true,
  legacyHeaders: false,
  store: getRateLimitStore(),
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      statusCode: 429,
      message: 'Too many requests from this IP address. Please slow down and try again later.',
      error: 'RATE_LIMIT_EXCEEDED',
      timestamp: new Date().toISOString(),
    });
  },
});
