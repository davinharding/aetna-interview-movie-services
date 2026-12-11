/**
 * Converts database rows into API shapes. Pure functions: no I/O, easy to unit test.
 *
 * This is where the source data's quirks are cleaned up, in one place:
 *   - Empty strings become null (84 blank release dates, blank overviews, 17 blank IMDb ids) (D12).
 *   - Runtime stored as '' becomes null, not Number('') = 0 (FM-17).
 *   - Budgets are formatted as dollars (D11).
 *   - JSON list columns become arrays of names, tolerating malformed JSON (FM-18).
 *   - Average ratings are rounded to 2 decimals for display.
 */
import { formatUsd } from '../../shared/format/currency.js';
import { parseNamedList } from '../../shared/format/named-list.js';
import type {
  MovieDetails,
  MovieDetailsRow,
  MovieSummary,
  MovieSummaryRow,
} from './movies.types.js';

/** '' and whitespace mean "no value" in this data; null says so honestly. */
export function blankToNull(value: string | null): string | null {
  return value === null || value.trim() === '' ? null : value;
}

/** 257 runtimes are stored as '' (text) rather than a number; those have no known runtime. */
export function toRuntime(value: number | string | null): number | null {
  return typeof value === 'number' ? value : null;
}

/** 3.178571... -> 3.18. Null (no ratings) stays null rather than becoming 0 (FM-23). */
export function roundRating(average: number | null): number | null {
  return average === null ? null : Math.round(average * 100) / 100;
}

export function toMovieSummary(row: MovieSummaryRow): MovieSummary {
  return {
    imdbId: blankToNull(row.imdbId),
    title: row.title,
    genres: parseNamedList(row.genres),
    releaseDate: blankToNull(row.releaseDate),
    budget: formatUsd(row.budget),
  };
}

/**
 * `imdbId` is passed in rather than read from the row: the row was looked up by that id, so it is
 * known to be non-blank, and this keeps the public type a plain string.
 */
export function toMovieDetails(
  row: MovieDetailsRow,
  imdbId: string,
  averageRating: number | null,
): MovieDetails {
  return {
    imdbId,
    title: row.title,
    description: blankToNull(row.overview),
    releaseDate: blankToNull(row.releaseDate),
    budget: formatUsd(row.budget),
    runtime: toRuntime(row.runtime),
    averageRating: roundRating(averageRating),
    genres: parseNamedList(row.genres),
    // Empty in every row of the provided data, but part of the story's contract (FM-20).
    originalLanguage: blankToNull(row.language),
    productionCompanies: parseNamedList(row.productionCompanies),
  };
}
