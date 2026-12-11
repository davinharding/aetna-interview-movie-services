/**
 * Composition root: the one place that creates concrete classes and wires them together.
 *
 *   SQLite files -> repositories -> services
 *   (movies.db -> movies repository ┐
 *    ratings.db -> ratings repository ┴-> MoviesService)
 *
 * Everything else receives its dependencies through constructors and never builds them itself.
 * To swap an implementation (e.g. ratings over HTTP instead of SQLite), change it here only.
 */
import type { AppConfig } from './config/env.js';
import { sqliteHealthCheck, type HealthCheck } from './modules/health/health.routes.js';
import { SqliteMoviesRepository } from './modules/movies/movies.repository.js';
import { MoviesService } from './modules/movies/movies.service.js';
import { SqliteRatingsRepository } from './modules/ratings/index.js';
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

  const moviesService = new MoviesService(
    new SqliteMoviesRepository(moviesDb),
    new SqliteRatingsRepository(ratingsDb),
  );

  return {
    moviesService,
    healthChecks: [sqliteHealthCheck('movies', moviesDb), sqliteHealthCheck('ratings', ratingsDb)],
    close: () => {
      moviesDb.close();
      ratingsDb.close();
    },
  };
}
