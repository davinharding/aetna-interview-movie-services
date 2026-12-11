/**
 * Business logic for movies: what each endpoint returns, independent of HTTP and SQL.
 *
 * Dependencies arrive through the constructor (dependency injection), so tests can pass fakes and
 * the composition root (src/container.ts) decides which real implementations to use.
 */
import {
  buildPage,
  toPageRequest,
  type PageRequest,
  type PageResult,
  type Paginated,
} from '../../shared/http/pagination.js';
import { toMovieSummary } from './movies.mapper.js';
import type { MoviesRepository } from './movies.repository.js';
import type { MovieSummary, MovieSummaryRow } from './movies.types.js';

export class MoviesService {
  constructor(private readonly movies: MoviesRepository) {}

  /** Story: list all movies, 50 per page. */
  list(page: number): Promise<Paginated<MovieSummary>> {
    return this.paginate(page, (request) => this.movies.findAll(request));
  }

  /**
   * Shared by every list endpoint: turn the page number into limit/offset, fetch, map rows to the
   * API shape, and wrap them in the pagination envelope. A new filtered list only has to supply
   * its own fetch function.
   */
  private async paginate(
    page: number,
    fetch: (request: PageRequest) => Promise<PageResult<MovieSummaryRow>>,
  ): Promise<Paginated<MovieSummary>> {
    const { items, totalItems } = await fetch(toPageRequest(page));
    return buildPage(items.map(toMovieSummary), totalItems, page);
  }
}
