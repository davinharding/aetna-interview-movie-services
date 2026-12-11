/**
 * The repositories' ping() methods, which back GET /health (spec FM-27), against real SQLite files
 * that break while open. Each test works on copies in a temp dir; db/*.db is never touched.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteMoviesRepository } from '../../src/modules/movies/movies.repository.js';
import { SqliteRatingsRepository } from '../../src/modules/ratings/ratings.repository.js';
import { openReadOnlyDatabase, type SqliteDatabase } from '../../src/shared/db/sqlite.js';

let dir: string;
const opened: SqliteDatabase[] = [];

/** Copies a database into the temp dir and opens the copy read-only, as the app does. */
function openCopy(name: 'movies' | 'ratings'): { file: string; db: SqliteDatabase } {
  const file = path.join(dir, `${name}.db`);
  fs.copyFileSync(`./db/${name}.db`, file);
  const db = openReadOnlyDatabase(file, name);
  opened.push(db);
  return { file, db };
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ping-'));
});

afterEach(() => {
  opened.splice(0).forEach((db) => db.close());
  fs.rmSync(dir, { recursive: true, force: true });
});

describe.each([
  { name: 'movies' as const, build: (db: SqliteDatabase) => new SqliteMoviesRepository(db) },
  { name: 'ratings' as const, build: (db: SqliteDatabase) => new SqliteRatingsRepository(db) },
])('$name repository ping()', ({ name, build }) => {
  it('resolves while the table is readable', async () => {
    const { db } = openCopy(name);
    await expect(build(db).ping()).resolves.toBeUndefined();
  });

  it('rejects when the file is truncated to 0 bytes while open', async () => {
    // A 0-byte file is a valid, empty database: a sqlite_master probe would still pass here.
    const { file, db } = openCopy(name);
    const repository = build(db);
    fs.truncateSync(file, 0);
    await expect(repository.ping()).rejects.toThrow(/no such table/);
  });

  it('rejects when the file is overwritten with junk while open', async () => {
    const { file, db } = openCopy(name);
    const repository = build(db);
    fs.writeFileSync(file, Buffer.alloc(8192, 0x5a));
    await expect(repository.ping()).rejects.toThrow(/not a database/);
  });
});
