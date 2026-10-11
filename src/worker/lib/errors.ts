import { ApiError } from '../../shared/types.js';

/**
 * Custom application error with HTTP status codes and standard codes.
 */
export class AppError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(message: string, code: string, status = 500) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
  }

  public toResponse(): ApiError {
    return {
      error: this.message,
      code: this.code,
      status: this.status,
    };
  }
}

export class UpstreamError extends AppError {
  constructor(message: string) {
    super(message, 'UPSTREAM_ERROR', 502);
  }
}

export class ParseError extends AppError {
  constructor(message: string) {
    super(message, 'PARSE_ERROR', 500);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource not found') {
    super(message, 'NOT_FOUND', 404);
  }
}
