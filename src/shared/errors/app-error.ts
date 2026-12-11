/**
 * Application error types.
 *
 * Services and controllers throw these instead of writing HTTP responses themselves. The central
 * error handler (shared/http/error-handler.ts) turns each one into the standard error envelope.
 * That keeps the status code, error code and message for each failure defined in one place.
 */

/** One field-level problem, e.g. { path: 'page', message: 'page must be ...' }. */
export interface ErrorDetail {
  path: string;
  message: string;
}

/** Base class: an error that is safe to show to API clients, with its HTTP status and code. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** 400: the request's params or query failed validation. */
export class ValidationError extends AppError {
  constructor(details: ErrorDetail[]) {
    super(400, 'VALIDATION_ERROR', 'Invalid request parameters.', details);
  }
}

/** 404: a specific resource (e.g. one movie) does not exist. */
export class NotFoundError extends AppError {
  constructor(code: string, message: string) {
    super(404, code, message);
  }
}
