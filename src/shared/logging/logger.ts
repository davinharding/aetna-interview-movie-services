/**
 * Structured logging (12-factor, factor XI: logs are an event stream on stdout).
 *
 * Production output is one JSON object per line, which CloudWatch and New Relic can parse and
 * search. Every request gets an id (taken from the caller's X-Request-Id header when it is safe,
 * otherwise a new UUID). The id is attached to every log line for that request and echoed back in
 * the response header, so one request can be traced across logs and client reports.
 */
import { randomUUID } from 'node:crypto';
import { pino, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { AppConfig } from '../../config/env.js';

export const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * Caller-supplied ids are only trusted if short and made of word characters and dashes.
 * Anything else (very long values, newlines, spaces) could bloat or forge log lines (spec FM-31).
 */
const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

/** Returns the caller's request id if it is safe to reuse, otherwise a fresh UUID. */
export function resolveRequestId(incoming: unknown): string {
  return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
}

/** The application logger. Pretty-printed in development, raw JSON everywhere else. */
export function createLogger(config: Pick<AppConfig, 'logLevel' | 'nodeEnv'>): Logger {
  return pino({
    level: config.logLevel,
    // This API has no auth today, but credentials must never reach the logs if a gateway adds them.
    redact: ['req.headers.authorization', 'req.headers.cookie'],
    ...(config.nodeEnv === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
  });
}

/** Express middleware: assigns the request id and logs one line per completed request. */
export function createHttpLogger(logger: Logger) {
  return pinoHttp({
    logger,
    // Load balancers poll /health every few seconds; logging each poll would bury real traffic.
    autoLogging: { ignore: (req) => req.url === '/health' },
    genReqId: (req, res) => {
      const id = resolveRequestId(req.headers[REQUEST_ID_HEADER.toLowerCase()]);
      res.setHeader(REQUEST_ID_HEADER, id);
      return id;
    },
    // Log level follows the outcome, so alerts can key off level: 5xx = error, 4xx = warn.
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
  });
}
