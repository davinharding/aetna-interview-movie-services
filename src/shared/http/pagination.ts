/**
 * Pagination shared by every list endpoint.
 *
 * The stories fix the page size at 50, chosen with a 1-based `page` query param. Lists return:
 *   { data: [...], pagination: { page, pageSize, totalItems, totalPages } }
 * Totals let a client build a pager. A page past the end returns 200 with empty `data` and the
 * real totals, so the client can tell it went too far (spec FM-04).
 */
import { z } from 'zod';

export const PAGE_SIZE = 50;

/** Upper bound so (page - 1) * PAGE_SIZE stays a small, safe integer for SQLite's OFFSET (FM-03). */
export const MAX_PAGE = 1_000_000;

const PAGE_MESSAGE = `page must be a whole number between 1 and ${MAX_PAGE}`;

/**
 * Query strings are always text, so the value is coerced with Number() first, then checked.
 * Together that rejects repeated params (`?page=1&page=2` arrives as an array and becomes NaN),
 * "abc" (NaN), "" (0, below the minimum) and "1.5" (not whole). Number() also reads spellings
 * such as "1e1" or "0x2" as the whole numbers they denote, which is harmless here.
 */
export const pageSchema = z.coerce
  .number({ error: PAGE_MESSAGE })
  .int({ error: PAGE_MESSAGE })
  .min(1, { error: PAGE_MESSAGE })
  .max(MAX_PAGE, { error: PAGE_MESSAGE })
  .default(1);

/** What a repository needs to fetch one page. */
export interface PageRequest {
  page: number;
  limit: number;
  offset: number;
}

/** What a repository returns for one page: the rows, plus how many rows match in total. */
export interface PageResult<T> {
  items: T[];
  totalItems: number;
}

/** The response envelope for every list endpoint. */
export interface Paginated<T> {
  data: T[];
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export function toPageRequest(page: number): PageRequest {
  return { page, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
}

export function buildPage<T>(data: T[], totalItems: number, page: number): Paginated<T> {
  return {
    data,
    pagination: {
      page,
      pageSize: PAGE_SIZE,
      totalItems,
      totalPages: Math.ceil(totalItems / PAGE_SIZE),
    },
  };
}
