/**
 * Builds the Express app from its dependencies (a factory, so tests can build it with fakes).
 *
 * Middleware order matters and is the request pipeline, top to bottom:
 *   1. security headers, 2. request logging + request id, 3. /health, 4. API routes,
 *   5. 404 for anything unmatched, 6. error handler.
 * No body parser is mounted: every endpoint is a GET.
 */
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { createHealthRouter, type HealthCheck } from './modules/health/health.routes.js';
import { MoviesController } from './modules/movies/movies.controller.js';
import { createMoviesRouter } from './modules/movies/movies.routes.js';
import type { MoviesService } from './modules/movies/movies.service.js';
import { errorHandler, notFoundHandler } from './shared/http/error-handler.js';
import { createHttpLogger } from './shared/logging/logger.js';

export const API_PREFIX = '/api/v1';

export interface AppDependencies {
  logger: Logger;
  moviesService: MoviesService;
  healthChecks: HealthCheck[];
}

export function createApp({ logger, moviesService, healthChecks }: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by'); // don't advertise the framework (FM-33)
  app.use(helmet());
  app.use(createHttpLogger(logger));

  app.use('/health', createHealthRouter(healthChecks));
  app.use(`${API_PREFIX}/movies`, createMoviesRouter(new MoviesController(moviesService)));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
