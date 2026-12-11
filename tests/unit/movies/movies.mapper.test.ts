import { describe, expect, it } from 'vitest';
import {
  blankToNull,
  roundRating,
  toMovieSummary,
  toRuntime,
} from '../../../src/modules/movies/movies.mapper.js';
import type { MovieSummaryRow } from '../../../src/modules/movies/movies.types.js';

const row: MovieSummaryRow = {
  imdbId: 'tt0113101',
  title: 'Four Rooms',
  genres: '[{"id": 80, "name": "Crime"}, {"id": 35, "name": "Comedy"}]',
  releaseDate: '1995-12-09',
  budget: 4000000,
};

describe('blankToNull', () => {
  it.each([
    [null, null],
    ['', null],
    ['   ', null],
    ['x', 'x'],
  ])('%j -> %j', (input, expected) => {
    expect(blankToNull(input)).toBe(expected);
  });
});

describe('toMovieSummary', () => {
  it('maps a row to the public list shape', () => {
    expect(toMovieSummary(row)).toEqual({
      imdbId: 'tt0113101',
      title: 'Four Rooms',
      genres: ['Crime', 'Comedy'],
      releaseDate: '1995-12-09',
      budget: '$4,000,000',
    });
  });

  // FM-17, FM-22: blank source values become null rather than leaking "".
  it('turns blank IMDb ids and release dates into null', () => {
    const summary = toMovieSummary({ ...row, imdbId: '', releaseDate: '', genres: '[]' });
    expect(summary.imdbId).toBeNull();
    expect(summary.releaseDate).toBeNull();
    expect(summary.genres).toEqual([]);
  });
});

// FM-17: 257 runtimes are stored as '' (text); Number('') would wrongly give 0 minutes.
describe('toRuntime', () => {
  it.each([
    [98, 98],
    ['', null],
    [null, null],
  ])('%j -> %j', (input, expected) => {
    expect(toRuntime(input)).toBe(expected);
  });
});

// FM-23: no ratings stays null instead of becoming 0.
describe('roundRating', () => {
  it.each([
    [3.178571, 3.18],
    [4.4871, 4.49],
    [5, 5],
    [null, null],
  ])('%j -> %j', (input, expected) => {
    expect(roundRating(input)).toBe(expected);
  });
});
