/**
 * The last two middlewares in the app: the 404 handler and the central error handler.
 *
 * Every error response in the API goes through here, so clients always get the same shape:
 *   { "error": { "code", "message", "details"?, "requestId" } }
 * Unexpected errors are logged in full (with the request id) but the client only sees a generic
 * message: no stack traces, SQL or file paths leak out (spec FM-26).
 */
import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { AppError, NotFoundError, type ErrorDetail } from '../errors/app-error.js';

interface ErrorBody {
  error: { code: string; message: string; details?: ErrorDetail[]; requestId: string };
}

function errorBody(
  req: Request,
  code: string,
  message: string,
  details?: ErrorDetail[],
): ErrorBody {
  // pino-http types the id loosely (string | number | object); our genReqId always returns a string.
  const requestId = typeof req.id === 'string' ? req.id : 'unknown';
  return {
    error: { code, message, ...(details ? { details } : {}), requestId },
  };
}

/** Express errors such as a malformed percent-encoded URL carry a 4xx `status` (spec FM-34). */
function clientErrorStatus(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

/** Runs when no route matched: a JSON 404 instead of Express's default HTML page (spec FM-15). */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(
    new NotFoundError(
      'ROUTE_NOT_FOUND',
      `No route for ${req.method} ${req.path}. See the README for available endpoints.`,
    ),
  );
};

/** Converts any thrown or forwarded error into the standard error envelope. */
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  // If streaming a response already started, Express must close the connection itself.
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json(errorBody(req, err.code, err.message, err.details));
    return;
  }

  const status = clientErrorStatus(err);
  if (status !== undefined) {
    res.status(status).json(errorBody(req, 'BAD_REQUEST', 'The request could not be understood.'));
    return;
  }

  req.log.error({ err }, 'Unhandled error');
  res
    .status(500)
    .json(
      errorBody(
        req,
        'INTERNAL_ERROR',
        'Something went wrong on our side. Please retry; if it keeps happening, share this requestId with support.',
      ),
    );
};
