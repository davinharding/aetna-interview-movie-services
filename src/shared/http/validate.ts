/**
 * Validation at the HTTP edge.
 *
 * Controllers pass raw `req.params` / `req.query` through a Zod schema here. On success they get
 * a typed, coerced value (e.g. page "2" becomes the number 2). On failure a ValidationError is
 * thrown, which the error handler turns into a 400 listing every invalid field in that input.
 * (Controllers parse path params before the query string, so a request with a bad year and a bad
 * order reports the year first.)
 */
import type { z } from 'zod';
import { ValidationError } from '../errors/app-error.js';

export function parseOrThrow<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      result.error.issues.map((issue) => ({
        path: issue.path.join('.') || '(request)',
        message: issue.message,
      })),
    );
  }
  return result.data;
}
