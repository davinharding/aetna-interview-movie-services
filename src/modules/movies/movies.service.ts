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
import { NotFoundError } from '../../shared/errors/app-error.js';
import type { RatingsRepository } from '../ratings/ratings.repository.js';
import { toMovieDetails, toMovieSummary } from './movies.mapper.js';
import type { MoviesRepository } from './movies.repository.js';
import type { MovieDetails, MovieSummary, MovieSummaryRow, SortOrder } from './movies.types.js';

export class MoviesService {
  constructor(
    private readonly movies: MoviesRepository,
    private readonly ratings: RatingsRepository,
  ) {}

  /** Story: list all movies, 50 per page. */
  list(page: number): Promise<Paginated<MovieSummary>> {
    return this.paginate(page, (request) => this.movies.findAll(request));
  }

  /** Story: movies from one year, in chronological order (or reverse with order = 'desc'). */
  listByYear(year: number, order: SortOrder, page: number): Promise<Paginated<MovieSummary>> {
    return this.paginate(page, (request) => this.movies.findByYear(year, order, request));
  }

  /** Story: movies in one genre, 50 per page. An unknown genre is an empty page, not an error. */
  listByGenre(genre: string, page: number): Promise<Paginated<MovieSummary>> {
    return this.paginate(page, (request) => this.movies.findByGenre(genre, request));
  }

  /**
   * Story: details for one movie, including its average rating from the ratings database.
   * The two databases are composed here, in the service, rather than joined in SQL (spec D6).
   * If the ratings lookup fails, the error propagates (500) instead of returning null: null would
   * claim "no ratings" when the truth is "unknown" (spec FM-28).
   */
  async getDetails(imdbId: string): Promise<MovieDetails> {
    const movie = await this.movies.findByImdbId(imdbId);
    if (!movie) {
      throw new NotFoundError('MOVIE_NOT_FOUND', `No movie found with IMDb id ${imdbId}.`);
    }
    const averageRating = await this.ratings.getAverageRating(movie.movieId);
    return toMovieDetails(movie, imdbId, averageRating);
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
