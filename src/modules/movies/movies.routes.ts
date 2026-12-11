/**
 * The URL table for the movies module, mounted at /api/v1/movies in app.ts.
 * Reading this file shows every movies endpoint and which controller method serves it.
 */
import { Router } from 'express';
import type { MoviesController } from './movies.controller.js';

export function createMoviesRouter(controller: MoviesController): Router {
  const router = Router();

  router.get('/', controller.list);
  router.get('/year/:year', controller.listByYear);
  router.get('/genre/:genre', controller.listByGenre);
  // Keep '/:imdbId' last: it matches any single segment, so more specific routes go above it.
  router.get('/:imdbId', controller.getDetails);

  return router;
}
