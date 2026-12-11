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
