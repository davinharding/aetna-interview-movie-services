/**
 * Builds the real app (real container, real SQLite files) for integration tests,
 * with logging silenced so test output stays readable.
 */
import type { Express } from 'express';
import { pino } from 'pino';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { buildContainer } from '../../src/container.js';

export const silentLogger = pino({ level: 'silent' });

export function buildRealApp() {
  const container = buildContainer(loadConfig({ NODE_ENV: 'test' }));
  const app = createApp({
    logger: silentLogger,
    moviesService: container.moviesService,
    healthChecks: container.healthChecks,
  });
  return { app, close: () => container.close() };
}

/**
 * Builds the real app once for a test file and closes it afterwards. Call at the top of the file;
 * read `.app` inside tests (it exists once beforeAll has run).
 */
export function useRealApp(): { readonly app: Express } {
  let built: ReturnType<typeof buildRealApp> | undefined;
  beforeAll(() => {
    built = buildRealApp();
  });
  afterAll(() => {
    built?.close();
  });
  return {
    get app() {
      if (!built) throw new Error('useRealApp(): the app is only available inside tests');
      return built.app;
    },
  };
}

/** Exactly the fields of a list item that the stories ask for, sorted. */
export const SUMMARY_KEYS = ['budget', 'genres', 'imdbId', 'releaseDate', 'title'];
