import mongoose from 'mongoose';
import { redisClient } from '../config/redis.config.js';
import { ENV } from '../config/env.config.js';

export interface HealthCheckResponse {
  status: 'OK' | 'DEGRADED' | 'ERROR';
  uptime: number;
  environment: string;
  services: {
    database: {
      status: string;
      readyState: number;
    };
    redis: {
      status: string;
      ping: string;
    };
  };
  system: {
    nodeVersion: string;
    memoryUsage: {
      rss: string;
      heapTotal: string;
      heapUsed: string;
    };
  };
}

export class HealthService {
  public static async getHealthStatus(): Promise<HealthCheckResponse> {
    // 1. Check MongoDB state
    const dbStateNames: Record<number, string> = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting',
    };
    const dbStateCode = mongoose.connection.readyState;
    const dbStatus = dbStateNames[dbStateCode] || 'unknown';

    // 2. Check Redis Ping
    let redisStatus = 'disconnected';
    let redisPing = 'FAILED';

    try {
      if (redisClient.status === 'ready' || redisClient.status === 'connect') {
        const pingResult = await redisClient.ping();
        if (pingResult === 'PONG') {
          redisStatus = 'connected';
          redisPing = 'PONG';
        }
      }
    } catch {
      redisStatus = 'error';
      redisPing = 'FAILED';
    }

    // Determine overall system health status
    let overallStatus: 'OK' | 'DEGRADED' | 'ERROR' = 'OK';
    if (dbStatus !== 'connected' || redisStatus !== 'connected') {
      overallStatus = dbStatus === 'connected' || redisStatus === 'connected' ? 'DEGRADED' : 'ERROR';
    }

    // Format memory usage helper
    const formatMB = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
    const mem = process.memoryUsage();

    return {
      status: overallStatus,
      uptime: process.uptime(),
      environment: ENV.NODE_ENV,
      services: {
        database: {
          status: dbStatus,
          readyState: dbStateCode,
        },
        redis: {
          status: redisStatus,
          ping: redisPing,
        },
      },
      system: {
        nodeVersion: process.version,
        memoryUsage: {
          rss: formatMB(mem.rss),
          heapTotal: formatMB(mem.heapTotal),
          heapUsed: formatMB(mem.heapUsed),
        },
      },
    };
  }
}
