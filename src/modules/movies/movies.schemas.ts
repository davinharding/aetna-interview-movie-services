/**
 * Zod schemas for the movies endpoints' path params and query strings.
 *
 * Each schema states the rules for one input in one place, and gives the controller a typed value.
 * Unknown query params are ignored (Zod strips them), so clients adding e.g. tracking params do
 * not get errors.
 */
import { z } from 'zod';
import { pageSchema } from '../../shared/http/pagination.js';
import { SORT_ORDERS } from './movies.types.js';

/** ?page= for GET /movies and GET /movies/genre/:genre. */
export const listQuerySchema = z.object({ page: pageSchema });

const YEAR_MESSAGE = 'year must be a 4-digit year between 1800 and 2100';

/**
 * :year for GET /movies/year/:year. Exactly 4 digits, so "95", "19955" and "1995.0" are rejected.
 * The earliest release in the data is 1874; a valid year with no movies returns an empty page.
 */
export const yearParamsSchema = z.object({
  year: z
    .string()
    .regex(/^\d{4}$/, { error: YEAR_MESSAGE })
    .transform(Number)
    .refine((year) => year >= 1800 && year <= 2100, { error: YEAR_MESSAGE }),
});

const ORDER_MESSAGE = 'order must be "asc" or "desc"';

/** ?page=&order= for GET /movies/year/:year. order is case-insensitive and defaults to "asc" (FM-07). */
export const yearQuerySchema = z.object({
  page: pageSchema,
  order: z
    .string({ error: ORDER_MESSAGE })
    .toLowerCase()
    .pipe(z.enum(SORT_ORDERS, { error: ORDER_MESSAGE }))
    .default('asc'),
});

const GENRE_MESSAGE = 'genre must be 1 to 50 characters';

/**
 * :genre for GET /movies/genre/:genre. Express has already URL-decoded it ("Science%20Fiction"
 * arrives as "Science Fiction"). Surrounding spaces are trimmed (FM-09). An unknown genre is
 * allowed through and returns an empty page: a filter that matches nothing is still a valid
 * query (FM-08).
 */
export const genreParamsSchema = z.object({
  genre: z.string().trim().min(1, { error: GENRE_MESSAGE }).max(50, { error: GENRE_MESSAGE }),
});

/**
 * :imdbId for GET /movies/:imdbId. Every IMDb id in the data is "tt" + 7 digits; 8 digits are
 * allowed for newer titles. Rejecting bad ids here saves a pointless DB lookup (FM-11), and means
 * the 17 movies with a blank IMDb id can never be requested (FM-22).
 */
export const imdbIdParamsSchema = z.object({
  imdbId: z.string().regex(/^tt\d{7,8}$/, {
    error: 'imdbId must look like tt0113101 ("tt" followed by 7 or 8 digits)',
  }),
});
