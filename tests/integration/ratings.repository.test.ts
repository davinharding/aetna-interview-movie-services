/** SqliteRatingsRepository against the real ratings DB. */
import { afterAll, describe, expect, it } from 'vitest';
import { SqliteRatingsRepository } from '../../src/modules/ratings/ratings.repository.js';
import { openReadOnlyDatabase } from '../../src/shared/db/sqlite.js';

const db = openReadOnlyDatabase('./db/ratings.db', 'ratings');
const repository = new SqliteRatingsRepository(db);

afterAll(() => {
  db.close();
});

describe('SqliteRatingsRepository.getAverageRating', () => {
  it('returns the mean of all ratings for a movie id', async () => {
    // movieId 31 has 42 ratings averaging 3.178571...
    expect(await repository.getAverageRating(31)).toBeCloseTo(3.1786, 4);
  });

  it('returns null when a movie has no ratings (FM-23)', async () => {
    // movieId 33 (Unforgiven in the movies DB) has no rows in the ratings DB.
    expect(await repository.getAverageRating(33)).toBeNull();
  });
});
