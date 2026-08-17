import mongoose from 'mongoose';
import dns from 'node:dns';
import { ENV } from './env.config.js';
import { logger } from '../utils/logger.js';

// Fix querySrv ECONNREFUSED issue by forcing Node.js to use Google & Cloudflare public DNS
dns.setServers(['8.8.8.8', '1.1.1.1']);

export const connectDB = async (): Promise<void> => {
  try {
    mongoose.connection.on('connecting', () => {
      logger.info('Connecting to MongoDB database...');
    });

    mongoose.connection.on('connected', () => {
      logger.info('MongoDB database connected successfully');
    });

    mongoose.connection.on('error', (err) => {
      logger.error(`MongoDB connection error: ${err.message}`);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB database connection lost');
    });

    // High Concurrency MongoDB Connection Settings (Targeted for 100k+ users)
    await mongoose.connect(ENV.MONGO_URI, {
      dbName: 'mcqbd', // Explicitly use 'mcqbd' database
      maxPoolSize: 100, // Handle up to 100 concurrent DB sockets per node instance
      minPoolSize: 10,  // Keep 10 idle sockets ready
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });
  } catch (error) {
    logger.error(`Failed to connect to MongoDB: ${(error as Error).message}`);
    // Non-fatal catch: allows app to boot up even if DB is reconnecting
  }
};

export const disconnectDB = async (): Promise<void> => {
  try {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected cleanly');
  } catch (error) {
    logger.error(`Error disconnecting MongoDB: ${(error as Error).message}`);
  }
};
