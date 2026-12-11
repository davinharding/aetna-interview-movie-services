import { describe, expect, it } from 'vitest';
import { parseNamedList } from '../../../src/shared/format/named-list.js';

describe('parseNamedList', () => {
  it('extracts names from valid TMDB JSON', () => {
    expect(parseNamedList('[{"id": 18, "name": "Drama"}, {"id": 80, "name": "Crime"}]')).toEqual([
      'Drama',
      'Crime',
    ]);
  });

  // FM-19
  it.each([null, '', '   ', '[]', '{}', 'not json at all', '[1, "x", null]'])(
    'returns [] for %j',
    (raw) => {
      expect(parseNamedList(raw)).toEqual([]);
    },
  );

  // FM-18: a real value from the movies DB with unescaped quotes inside a company name.
  it('recovers names from malformed JSON with unescaped quotes', () => {
    const raw =
      '[{"name": "Film Polski Film Agency", "id": 52}, {"name": "Zespól Filmowy "X"", "id": 6804}]';
    expect(parseNamedList(raw)).toEqual(['Film Polski Film Agency', 'Zespól Filmowy "X"']);
  });

  it('keeps an apostrophe-style quote in the middle of a name', () => {
    const raw = '[{"name": "Cooper"s Town Productions", "id": 213}]';
    expect(parseNamedList(raw)).toEqual(['Cooper"s Town Productions']);
  });
});
