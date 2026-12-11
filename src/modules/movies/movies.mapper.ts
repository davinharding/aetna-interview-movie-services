/**
 * Converts database rows into API shapes. Pure functions: no I/O, easy to unit test.
 *
 * This is where the source data's quirks are cleaned up, in one place:
 *   - Empty strings become null (84 blank release dates, blank overviews, 17 blank IMDb ids) (D12).
 *   - Runtime stored as '' becomes null, not Number('') = 0 (FM-17).
 *   - Budgets are formatted as dollars (D11).
 *   - JSON list columns become arrays of names, tolerating malformed JSON (FM-18).
 */
import { formatUsd } from '../../shared/format/currency.js';
import { parseNamedList } from '../../shared/format/named-list.js';
import type { MovieSummary, MovieSummaryRow } from './movies.types.js';

/** '' and whitespace mean "no value" in this data; null says so honestly. */
export function blankToNull(value: string | null): string | null {
  return value === null || value.trim() === '' ? null : value;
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
