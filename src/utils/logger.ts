import pino from 'pino';
import { ENV } from '../config/env.config.js';

export const logger = pino({
  level: ENV.NODE_ENV === 'production' ? 'info' : 'debug',
  transport:
    ENV.NODE_ENV !== 'production'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            ignore: 'pid,hostname',
            translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
            sync: true,
          },
        }
      : undefined,
});
