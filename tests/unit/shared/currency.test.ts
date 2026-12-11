import { describe, expect, it } from 'vitest';
import { formatUsd } from '../../../src/shared/format/currency.js';

describe('formatUsd', () => {
  it.each([
    [4_000_000, '$4,000,000'],
    [380_000_000, '$380,000,000'],
    [1, '$1'],
    // FM-16: 0 is the source value (TMDB uses it for "unknown"); shown as-is, documented in README.
    [0, '$0'],
  ])('formats %i as %s', (amount, expected) => {
    expect(formatUsd(amount)).toBe(expected);
  });

  it('passes null through', () => {
    expect(formatUsd(null)).toBeNull();
  });
});
