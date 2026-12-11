/**
 * Data access for the ratings database: a separate SQLite file, treated as a separate domain.
 *
 * The movies service reads ratings only through the RatingsRepository interface. Ratings are
 * deliberately not joined to movies in SQL (ATTACH + JOIN), so that if ratings became their own
 * microservice, an HTTP client implementing this same interface could replace this class without
 * changing the movies module (spec D6).
 *
 * Data caveat (spec FM-21): ratings.movieId values are MovieLens ids, while movies.movieId values
 * are TMDB ids. movieId is the only key the two databases share, so it is what the join uses, as the
 * story asks; but most matches pair a rating with a different film. The README explains this and
 * the fix (a links table mapping MovieLens ids to IMDb ids).
 */
import type { SqliteDatabase } from '../../shared/db/sqlite.js';

export interface RatingsRepository {
  /** Mean rating (0.5 to 5.0 scale) for a movie, or null when it has no ratings. */
  getAverageRating(movieId: number): Promise<number | null>;

  /** Resolves if the ratings table can be read; throws if not. Used by GET /health (FM-27). */
  ping(): Promise<void>;
}

export class SqliteRatingsRepository implements RatingsRepository {
  private readonly averageForMovie;
  private readonly probe;

  constructor(db: SqliteDatabase) {
    // AVG over zero rows returns NULL, which is how "no ratings" is detected.
    // No index exists on ratings.movieId; a full scan of the 100k rows measured under 5 ms.
    this.averageForMovie = db.prepare<[number], { average: number | null }>(
      'SELECT AVG(rating) AS average FROM ratings WHERE movieId = ?',
    );
    // Reads the ratings table itself: see SqliteMoviesRepository for why not sqlite_master.
    this.probe = db.prepare('SELECT 1 FROM ratings LIMIT 1');
  }

  async getAverageRating(movieId: number): Promise<number | null> {
    return this.averageForMovie.get(movieId)?.average ?? null;
  }

  async ping(): Promise<void> {
    this.probe.get();
  }
}
