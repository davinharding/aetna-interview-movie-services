import { describe, expect, it } from 'vitest';
import {
  buildPage,
  MAX_PAGE,
  PAGE_SIZE,
  pageSchema,
  toPageRequest,
} from '../../../src/shared/http/pagination.js';

describe('pageSchema', () => {
  it('defaults to page 1 when absent', () => {
    expect(pageSchema.parse(undefined)).toBe(1);
  });

  it.each([
    ['1', 1],
    ['2', 2],
    [String(MAX_PAGE), MAX_PAGE],
  ])('accepts %s', (input, expected) => {
    expect(pageSchema.parse(input)).toBe(expected);
  });

  // FM-01, FM-02, FM-03
  it.each(['0', '-1', '1.5', 'abc', '', String(MAX_PAGE + 1), ['1', '2']])(
    'rejects %j',
    (input) => {
      const result = pageSchema.safeParse(input);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(
        `page must be a whole number between 1 and ${MAX_PAGE}`,
      );
    },
  );
});

describe('toPageRequest', () => {
  it('turns a 1-based page into limit and offset', () => {
    expect(toPageRequest(1)).toEqual({ page: 1, limit: PAGE_SIZE, offset: 0 });
    expect(toPageRequest(3)).toEqual({ page: 3, limit: PAGE_SIZE, offset: 100 });
  });
});

describe('buildPage', () => {
  it.each([
    [0, 0],
    [50, 1],
    [51, 2],
    [45430, 909],
  ])('with %i items there are %i pages', (totalItems, totalPages) => {
    expect(buildPage([], totalItems, 1).pagination).toEqual({
      page: 1,
      pageSize: PAGE_SIZE,
      totalItems,
      totalPages,
    });
  });
});
