import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ValidationError } from '../../../src/shared/errors/app-error.js';
import { parseOrThrow } from '../../../src/shared/http/validate.js';

const schema = z.object({ year: z.coerce.number().int(), name: z.string().min(1) });

describe('parseOrThrow', () => {
  it('returns typed, coerced data on success', () => {
    expect(parseOrThrow(schema, { year: '1995', name: 'x' })).toEqual({ year: 1995, name: 'x' });
  });

  it('throws a ValidationError listing every invalid field', () => {
    let error: unknown;
    try {
      parseOrThrow(schema, { year: 'abc', name: '' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ValidationError);
    const { status, code, details } = error as ValidationError;
    expect(status).toBe(400);
    expect(code).toBe('VALIDATION_ERROR');
    expect(details?.map((d) => d.path)).toEqual(['year', 'name']);
  });
});
