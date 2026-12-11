/**
 * HTTP adapter for the movies endpoints: read and validate the request, call the service, send JSON.
 *
 * No business rules and no SQL live here. Errors are not caught: Express 5 forwards a rejected
 * promise from an async handler to the central error handler, which renders the error envelope.
 *
 * Handlers are arrow-function properties so `this` stays bound when the router calls them.
 */
import type { RequestHandler } from 'express';
import { parseOrThrow } from '../../shared/http/validate.js';
import type { MoviesService } from './movies.service.js';
import {
  genreParamsSchema,
  imdbIdParamsSchema,
  listQuerySchema,
  yearParamsSchema,
  yearQuerySchema,
} from './movies.schemas.js';

export class MoviesController {
  constructor(private readonly service: MoviesService) {}

  /** GET /api/v1/movies?page= */
  list: RequestHandler = async (req, res) => {
    const { page } = parseOrThrow(listQuerySchema, req.query);
    res.json(await this.service.list(page));
  };

  /** GET /api/v1/movies/year/:year?page=&order=asc|desc */
  listByYear: RequestHandler = async (req, res) => {
    const { year } = parseOrThrow(yearParamsSchema, req.params);
    const { page, order } = parseOrThrow(yearQuerySchema, req.query);
    res.json(await this.service.listByYear(year, order, page));
  };

  /** GET /api/v1/movies/genre/:genre?page= */
  listByGenre: RequestHandler = async (req, res) => {
    const { genre } = parseOrThrow(genreParamsSchema, req.params);
    const { page } = parseOrThrow(listQuerySchema, req.query);
    res.json(await this.service.listByGenre(genre, page));
  };

  /** GET /api/v1/movies/:imdbId */
  getDetails: RequestHandler = async (req, res) => {
    const { imdbId } = parseOrThrow(imdbIdParamsSchema, req.params);
    res.json(await this.service.getDetails(imdbId));
  };
}
