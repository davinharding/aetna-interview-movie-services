/**
 * Types for the movies domain.
 *
 * Two families of types, kept apart on purpose:
 *   - *Row types mirror what SQLite returns, quirks included (e.g. runtime can be '' text).
 *   - MovieSummary / MovieDetails are the public API shapes.
 * movies.mapper.ts is the only place that converts one into the other.
 */

/** Columns read for list endpoints. */
export interface MovieSummaryRow {
  imdbId: string;
  title: string;
  genres: string | null;
  releaseDate: string | null;
  budget: number | null;
}

/** Columns read for the details endpoint. */
export interface MovieDetailsRow extends MovieSummaryRow {
  movieId: number;
  overview: string | null;
  productionCompanies: string | null;
  /** REAL minutes, except 257 rows that store '' (text). */
  runtime: number | string | null;
  /** NULL in every row of the provided data. */
  language: string | null;
}

/** The two sort directions for the year endpoint; the zod schema validates against this list. */
export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** One item in any movie list. */
export interface MovieSummary {
  imdbId: string | null;
  title: string;
  genres: string[];
  releaseDate: string | null;
  /** US dollars, formatted, e.g. "$4,000,000". */
  budget: string | null;
}

/** The full record for one movie. */
export interface MovieDetails {
  imdbId: string;
  title: string;
  description: string | null;
  releaseDate: string | null;
  budget: string | null;
  /** Minutes. */
  runtime: number | null;
  /** Mean of all ratings for the movie, 2 decimals; null when it has none. */
  averageRating: number | null;
  genres: string[];
  originalLanguage: string | null;
  productionCompanies: string[];
}
