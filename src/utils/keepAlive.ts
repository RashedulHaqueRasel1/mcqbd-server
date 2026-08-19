import http from 'http';
import https from 'https';
import { ENV } from '../config/env.config.js';
import { logger } from './logger.js';

let keepAliveInterval: NodeJS.Timeout | null = null;

/**
 * Initialize Self-Keep-Alive Timer for Render / Cloud Hosting
 * Prevents Render Free Tier from going to sleep after 15 minutes of inactivity.
 */
export const initKeepAlive = (serverUrl?: string): void => {
  // Only activate in production or if RENDER / KEEP_ALIVE env is present
  const isProduction = ENV.NODE_ENV === 'production' || process.env.RENDER || process.env.KEEP_ALIVE === 'true';

  if (!isProduction) {
    logger.info('ℹ️ Self-Keep-Alive Timer disabled in development mode');
    return;
  }

  const targetUrl =
    serverUrl ||
    process.env.RENDER_EXTERNAL_URL ||
    process.env.SERVER_URL ||
    `http://localhost:${ENV.PORT}`;

  const healthEndpoint = `${targetUrl.replace(/\/$/, '')}/api/v1/health`;
  const PING_INTERVAL = 3 * 60 * 1000; // Ping every 3 minutes

  logger.info(`⏰ Self-Keep-Alive Timer initialized. Target: ${healthEndpoint} (Interval: 3m)`);

  keepAliveInterval = setInterval(() => {
    try {
      const client = healthEndpoint.startsWith('https') ? https : http;
      client
        .get(healthEndpoint, (res) => {
          logger.info(`💓 [KeepAlive Ping] Self-ping successful! (Status: ${res.statusCode})`);
        })
        .on('error', (err) => {
          logger.warn(`⚠️ [KeepAlive Ping] Self-ping request error: ${err.message}`);
        });
    } catch (error: any) {
      logger.warn(`⚠️ [KeepAlive Ping] Failed to trigger self-ping: ${error.message}`);
    }
  }, PING_INTERVAL);
};

export const stopKeepAlive = (): void => {
  if (keepAliveInterval) {
    clearInterval(keepAliveInterval);
    keepAliveInterval = null;
    logger.info('Stopped Self-Keep-Alive Timer cleanly.');
  }
};
