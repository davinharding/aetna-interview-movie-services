/**
 * Environment configuration (12-factor, factor III: config lives in the environment).
 *
 * Settings are read and validated once, at startup. Every value has a default that works for
 * local development, so `npm run dev` needs no .env file. Invalid values stop the process before
 * it listens, with every problem listed at once (spec FM-25).
 */
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const PORT_MESSAGE = 'must be a whole number between 1 and 65535';

const envSchema = z.object({
  PORT: z.coerce
    .number({ error: PORT_MESSAGE })
    .int({ error: PORT_MESSAGE })
    .min(1, { error: PORT_MESSAGE })
    .max(65535, { error: PORT_MESSAGE })
    .default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  MOVIES_DB_PATH: z.string().trim().min(1).default('./db/movies.db'),
  RATINGS_DB_PATH: z.string().trim().min(1).default('./db/ratings.db'),
});

/** Typed, validated settings. The rest of the app depends on this, never on process.env. */
export interface AppConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: (typeof LOG_LEVELS)[number];
  moviesDbPath: string;
  ratingsDbPath: string;
}

/** Thrown when the environment is invalid. `problems` holds one readable line per bad variable. */
export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
    this.name = 'ConfigError';
  }
}

/**
 * Parses the environment into an AppConfig.
 * Takes `env` as a parameter (defaulting to process.env) so tests can pass a plain object.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
  }
  const vars = result.data;
  return {
    port: vars.PORT,
    nodeEnv: vars.NODE_ENV,
    logLevel: vars.LOG_LEVEL,
    moviesDbPath: vars.MOVIES_DB_PATH,
    ratingsDbPath: vars.RATINGS_DB_PATH,
  };
}
