/**
 * Builds the real app (real container, real SQLite files) for integration tests,
 * with logging silenced so test output stays readable.
 */
import { pino } from 'pino';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { buildContainer } from '../../src/container.js';

export const silentLogger = pino({ level: 'silent' });

export function buildRealApp() {
  const container = buildContainer(loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }));
  const app = createApp({
    logger: silentLogger,
    moviesService: container.moviesService,
    healthChecks: container.healthChecks,
  });
  return { app, close: () => container.close() };
}
