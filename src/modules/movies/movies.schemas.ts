/**
 * Zod schemas for the movies endpoints' path params and query strings.
 *
 * Each schema states the rules for one input in one place, and gives the controller a typed value.
 * Unknown query params are ignored (Zod strips them), so clients adding e.g. tracking params do
 * not get errors.
 */
import { z } from 'zod';
import { pageSchema } from '../../shared/http/pagination.js';

/** ?page= for GET /movies. */
export const listQuerySchema = z.object({ page: pageSchema });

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
