export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  /** Machine-readable reason, with details the client may show */
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode: number = 500, isOperational: boolean = true, code?: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.code = code;
    this.details = details;

    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}
