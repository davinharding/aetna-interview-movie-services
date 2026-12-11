/**
 * Composition root: the one place that opens resources and creates the data and domain objects
 * (repositories, services, health checks). createApp() then builds the HTTP layer around them.
 *
 *   SQLite files -> repositories -> services
 *   (movies.db -> movies repository ┐
 *    ratings.db -> ratings repository ┴-> MoviesService)
 *
 * Below this file, classes receive their dependencies through constructors and never build them.
 * To swap an implementation (e.g. ratings over HTTP instead of SQLite), change it here only.
 */
import type { AppConfig } from './config/env.js';
import type { HealthCheck } from './modules/health/health.routes.js';
import { SqliteMoviesRepository } from './modules/movies/movies.repository.js';
import { MoviesService } from './modules/movies/movies.service.js';
import { SqliteRatingsRepository } from './modules/ratings/ratings.repository.js';
import { openReadOnlyDatabase } from './shared/db/sqlite.js';

export interface Container {
  moviesService: MoviesService;
  healthChecks: HealthCheck[];
  /** Releases the database handles. Called on shutdown. */
  close(): void;
}

export function buildContainer(config: AppConfig): Container {
  const moviesDb = openReadOnlyDatabase(config.moviesDbPath, 'movies');
  const ratingsDb = openReadOnlyDatabase(config.ratingsDbPath, 'ratings');

  const moviesRepository = new SqliteMoviesRepository(moviesDb);
  const ratingsRepository = new SqliteRatingsRepository(ratingsDb);

  return {
    moviesService: new MoviesService(moviesRepository, ratingsRepository),
    // /health asks each repository whether it can still read its own table (FM-27).
    healthChecks: [
      { name: 'movies', check: () => moviesRepository.ping() },
      { name: 'ratings', check: () => ratingsRepository.ping() },
    ],
    close: () => {
      moviesDb.close();
      ratingsDb.close();
    },
  };
}
