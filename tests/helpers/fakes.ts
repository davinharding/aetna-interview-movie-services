/**
 * In-memory fakes for the repository interfaces. Because services receive repositories through
 * their constructors, tests can swap in these fakes to control data and to inject failures.
 */
import type { MoviesRepository } from '../../src/modules/movies/movies.repository.js';
import type { MovieDetailsRow } from '../../src/modules/movies/movies.types.js';
import type { RatingsRepository } from '../../src/modules/ratings/ratings.repository.js';

export const fourRoomsRow: MovieDetailsRow = {
  movieId: 5,
  imdbId: 'tt0113101',
  title: 'Four Rooms',
  genres: '[{"id": 80, "name": "Crime"}, {"id": 35, "name": "Comedy"}]',
  releaseDate: '1995-12-09',
  budget: 4000000,
  overview: "It's Ted the Bellhop's first night on the job.",
  productionCompanies: '[{"name": "Miramax Films", "id": 14}]',
  runtime: 98,
  language: null,
};

/** A movies repository holding the given rows. Override any method to inject behavior. */
export function fakeMoviesRepository(
  rows: MovieDetailsRow[] = [fourRoomsRow],
  overrides: Partial<MoviesRepository> = {},
): MoviesRepository {
  return {
    findAll: async () => ({ items: rows, totalItems: rows.length }),
    findByYear: async () => ({ items: rows, totalItems: rows.length }),
    findByGenre: async () => ({ items: rows, totalItems: rows.length }),
    findByImdbId: async (imdbId) => rows.find((row) => row.imdbId === imdbId),
    ping: async () => {},
    ...overrides,
  };
}

/** A ratings repository answering from a movieId -> average map. */
export function fakeRatingsRepository(
  averages: Record<number, number> = {},
  overrides: Partial<RatingsRepository> = {},
): RatingsRepository {
  return {
    getAverageRating: async (movieId) => averages[movieId] ?? null,
    ping: async () => {},
    ...overrides,
  };
}
