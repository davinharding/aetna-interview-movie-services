/**
 * Opens the provided SQLite files. All driver options live here so every connection is the same.
 *
 * - readonly: the API can never write to the data, enforced by the driver, not by convention.
 * - fileMustExist: a wrong path fails at startup with a clear message. Without it, SQLite would
 *   silently create a new empty database and the API would return empty results (spec FM-24).
 */
import Database from 'better-sqlite3';

export type SqliteDatabase = Database.Database;

export function openReadOnlyDatabase(path: string, label: string): SqliteDatabase {
  try {
    return new Database(path, { readonly: true, fileMustExist: true });
  } catch (error) {
    throw new Error(`Could not open the ${label} database at "${path}" (check ${label.toUpperCase()}_DB_PATH)`, {
      cause: error,
    });
  }
}
