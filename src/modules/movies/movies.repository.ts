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
import type { MovieDetailsRow, MovieSummaryRow, SortOrder } from './movies.types.js';

export interface MoviesRepository {
  /** All movies, ordered by movieId so pages are stable. */
  findAll(page: PageRequest): Promise<PageResult<MovieSummaryRow>>;

  /** Movies released in `year`, ordered by release date (then movieId) in the given direction. */
  findByYear(
    year: number,
    order: SortOrder,
    page: PageRequest,
  ): Promise<PageResult<MovieSummaryRow>>;

  /** Movies tagged with `genre` (exact name, case-insensitive), ordered by movieId. */
  findByGenre(genre: string, page: PageRequest): Promise<PageResult<MovieSummaryRow>>;

  /** One movie by IMDb id, or undefined if there is none. */
  findByImdbId(imdbId: string): Promise<MovieDetailsRow | undefined>;

  /** Resolves if the movies table can be read; throws if not. Used by GET /health (FM-27). */
  ping(): Promise<void>;
}

const SUMMARY_COLUMNS = 'imdbId, title, genres, releaseDate, budget';
const DETAILS_COLUMNS = `movieId, ${SUMMARY_COLUMNS}, overview, productionCompanies, runtime, language`;

interface CountRow {
  total: number;
}

export class SqliteMoviesRepository implements MoviesRepository {
  private readonly listAll;
  private readonly countAll;
  private readonly listByYearAsc;
  private readonly listByYearDesc;
  private readonly countByYear;
  private readonly listByGenre;
  private readonly countByGenre;
  private readonly byImdbId;
  private readonly probe;

  constructor(db: SqliteDatabase) {
    this.listAll = db.prepare<[number, number], MovieSummaryRow>(
      `SELECT ${SUMMARY_COLUMNS} FROM movies ORDER BY movieId LIMIT ? OFFSET ?`,
    );
    this.countAll = db.prepare<[], CountRow>('SELECT COUNT(*) AS total FROM movies');

    // Year filter as a date range rather than substr(releaseDate, 1, 4) = ?: same result, but a
    // range can use an index on releaseDate if one is ever added. ISO dates sort correctly as text,
    // and blank release dates ('') sort before every real date, so they never match (spec D14).
    const inYear = 'WHERE releaseDate >= ? AND releaseDate < ?';
    // SQL can bind values but not keywords, so ASC/DESC cannot be a `?` parameter. Instead there is
    // one statement per direction, and the service passes a validated 'asc' | 'desc' (FM-13).
    // movieId breaks ties between movies released on the same day, keeping pages stable (D16).
    this.listByYearAsc = db.prepare<[string, string, number, number], MovieSummaryRow>(
      `SELECT ${SUMMARY_COLUMNS} FROM movies ${inYear} ORDER BY releaseDate ASC, movieId ASC LIMIT ? OFFSET ?`,
    );
    this.listByYearDesc = db.prepare<[string, string, number, number], MovieSummaryRow>(
      `SELECT ${SUMMARY_COLUMNS} FROM movies ${inYear} ORDER BY releaseDate DESC, movieId DESC LIMIT ? OFFSET ?`,
    );
    this.countByYear = db.prepare<[string, string], CountRow>(
      `SELECT COUNT(*) AS total FROM movies ${inYear}`,
    );

    // genres holds JSON like [{"id": 18, "name": "Drama"}]. json_each expands it into rows so the
    // match is on a whole genre name. A LIKE '%Drama%' search could match the wrong genre or
    // text inside another field. json_valid guards json_each, which throws on invalid JSON (every
    // genres value is valid today). lower() on both sides makes the match case-insensitive (D15).
    const hasGenre = `WHERE json_valid(genres) AND EXISTS (
      SELECT 1 FROM json_each(genres) WHERE lower(json_extract(value, '$.name')) = lower(?)
    )`;
    this.listByGenre = db.prepare<[string, number, number], MovieSummaryRow>(
      `SELECT ${SUMMARY_COLUMNS} FROM movies ${hasGenre} ORDER BY movieId LIMIT ? OFFSET ?`,
    );
    this.countByGenre = db.prepare<[string], CountRow>(
      `SELECT COUNT(*) AS total FROM movies ${hasGenre}`,
    );

    this.byImdbId = db.prepare<[string], MovieDetailsRow>(
      `SELECT ${DETAILS_COLUMNS} FROM movies WHERE imdbId = ? LIMIT 1`,
    );

    // Reads the movies table itself, not sqlite_master: a file truncated to 0 bytes is a valid,
    // empty database, so only a read of the real table notices that the data is gone.
    this.probe = db.prepare('SELECT 1 FROM movies LIMIT 1');
  }

  async findAll({ limit, offset }: PageRequest): Promise<PageResult<MovieSummaryRow>> {
    return {
      items: this.listAll.all(limit, offset),
      totalItems: this.countAll.get()?.total ?? 0,
    };
  }

  async findByYear(
    year: number,
    order: SortOrder,
    { limit, offset }: PageRequest,
  ): Promise<PageResult<MovieSummaryRow>> {
    const from = `${year}-01-01`;
    const to = `${year + 1}-01-01`;
    const list = order === 'desc' ? this.listByYearDesc : this.listByYearAsc;
    return {
      items: list.all(from, to, limit, offset),
      totalItems: this.countByYear.get(from, to)?.total ?? 0,
    };
  }

  async findByGenre(
    genre: string,
    { limit, offset }: PageRequest,
  ): Promise<PageResult<MovieSummaryRow>> {
    return {
      items: this.listByGenre.all(genre, limit, offset),
      totalItems: this.countByGenre.get(genre)?.total ?? 0,
    };
  }

  async findByImdbId(imdbId: string): Promise<MovieDetailsRow | undefined> {
    return this.byImdbId.get(imdbId);
  }

  async ping(): Promise<void> {
    this.probe.get();
  }
}
