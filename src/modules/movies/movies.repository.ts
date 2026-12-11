/**
 * Data access for the movies database. The only file in the movies module that contains SQL.
 *
 * The service depends on the MoviesRepository interface, not on this SQLite class, so the store
 * could change (Postgres, another service) without touching business logic. Methods are async
 * even though better-sqlite3 is synchronous, so that swap would not change the interface (D4).
 *
 * Every statement is prepared once, in the constructor, and uses bound `?` parameters only:
 * request input is never concatenated into SQL (spec FM-13).
 */
import type { SqliteDatabase } from '../../shared/db/sqlite.js';
import type { PageRequest, PageResult } from '../../shared/http/pagination.js';
import type { MovieSummaryRow } from './movies.types.js';

export interface MoviesRepository {
  /** All movies, ordered by movieId so pages are stable. */
  findAll(page: PageRequest): Promise<PageResult<MovieSummaryRow>>;
}

const SUMMARY_COLUMNS = 'imdbId, title, genres, releaseDate, budget';

interface CountRow {
  total: number;
}

export class SqliteMoviesRepository implements MoviesRepository {
  private readonly listAll;
  private readonly countAll;

  constructor(db: SqliteDatabase) {
    this.listAll = db.prepare<[number, number], MovieSummaryRow>(
      `SELECT ${SUMMARY_COLUMNS} FROM movies ORDER BY movieId LIMIT ? OFFSET ?`,
    );
    this.countAll = db.prepare<[], CountRow>('SELECT COUNT(*) AS total FROM movies');
  }

  async findAll({ limit, offset }: PageRequest): Promise<PageResult<MovieSummaryRow>> {
    return {
      items: this.listAll.all(limit, offset),
      totalItems: this.countAll.get()?.total ?? 0,
    };
  }
}
