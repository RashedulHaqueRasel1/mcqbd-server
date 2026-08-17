import jwt, { SignOptions } from 'jsonwebtoken';
import { ENV } from '../config/env.config.js';

export interface JwtUserPayload {
  userId: string;
  role: string;
}

export const generateAccessToken = (payload: JwtUserPayload): string => {
  const options: SignOptions = {
    expiresIn: ENV.JWT_EXPIRES_IN as any,
  };
  return jwt.sign(payload, ENV.JWT_SECRET, options);
};

export const generateRefreshToken = (payload: { userId: string }): string => {
  const options: SignOptions = {
    expiresIn: ENV.REFRESH_TOKEN_EXPIRES_IN as any,
  };
  return jwt.sign(payload, ENV.REFRESH_TOKEN_SECRET, options);
};

export const verifyAccessToken = (token: string): JwtUserPayload => {
  return jwt.verify(token, ENV.JWT_SECRET) as JwtUserPayload;
};

export const verifyRefreshToken = (token: string): { userId: string } => {
  return jwt.verify(token, ENV.REFRESH_TOKEN_SECRET) as { userId: string };
};
