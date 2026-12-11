/**
 * Public surface of the ratings module. Other modules import from here, never from internal files,
 * so the module's internals can change without breaking its consumers.
 */
export type { RatingsRepository } from './ratings.repository.js';
export { SqliteRatingsRepository } from './ratings.repository.js';
