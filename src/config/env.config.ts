import dotenv from 'dotenv';
dotenv.config();

export const ENV = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '5000', 10),
  MONGO_URI: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mcqbd',
  REDIS_URL: process.env.REDIS_URL || undefined,
  REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
  REDIS_PORT: parseInt(process.env.REDIS_PORT || '6379', 10),
  REDIS_PASSWORD: process.env.REDIS_PASSWORD || undefined,
  RATE_LIMIT_WINDOW_MS: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
  RATE_LIMIT_MAX_REQUESTS: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '1000', 10),
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',

  // Security & Authentication
  JWT_SECRET: process.env.JWT_SECRET || 'mcqbd_super_secret_jwt_access_key_2026_production_grade',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '15m',
  REFRESH_TOKEN_SECRET: process.env.REFRESH_TOKEN_SECRET || 'mcqbd_super_secret_refresh_token_key_2026_production_grade',
  REFRESH_TOKEN_EXPIRES_IN: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d',

  // OTP Verification for Development & Production
  DEFAULT_TEST_OTP: process.env.DEFAULT_TEST_OTP || '1234',
  ENABLE_SMS_GATEWAY: process.env.ENABLE_SMS_GATEWAY === 'true',

  // Brevo Email & OTP Configuration
  BREVO_API_KEY: process.env.BREVO_API_KEY || '',
  BREVO_SENDER_EMAIL: process.env.BREVO_SENDER_EMAIL || 'rashedulhaque.bdcalling@gmail.com',
  BREVO_SENDER_NAME: process.env.BREVO_SENDER_NAME || 'Blank Notes',
  OTP_EXPIRES_IN_MINUTES: parseInt(process.env.OTP_EXPIRES_IN_MINUTES || '5', 10),
  OTP_MAX_ATTEMPTS_PER_WINDOW: parseInt(process.env.OTP_MAX_ATTEMPTS_PER_WINDOW || '5', 10),

  // Cloudinary Storage Configuration
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || 'k5rorzrn',
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY || '',
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET || '',
  CLOUDINARY_UPLOAD_PRESET: process.env.CLOUDINARY_UPLOAD_PRESET || 'mcqbd_preset',
};
