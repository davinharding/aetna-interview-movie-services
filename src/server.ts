/**
 * Process entrypoint: load config, build dependencies, start the HTTP server.
 *
 * Startup fails fast: bad config or a missing database exits with code 1 and a clear message
 * before the server accepts any traffic.
 */
import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config/env.js';
import { buildContainer } from './container.js';
import { createLogger } from './shared/logging/logger.js';

function main(): void {
  // Optional local convenience. In deployed environments, config comes from real env vars.
  if (existsSync('.env')) process.loadEnvFile('.env');

  let config;
  try {
    config = loadConfig();
  } catch (error) {
    // No logger yet (its level comes from config), so write straight to stderr.
    console.error(error instanceof ConfigError ? error.message : error);
    process.exit(1);
  }

  const logger = createLogger(config);

  let container;
  try {
    container = buildContainer(config);
  } catch (error) {
    logger.fatal({ err: error }, 'Startup failed');
    process.exit(1);
  }

  const app = createApp({ logger, moviesService: container.moviesService });

  // Express 5 passes listen errors (e.g. port already in use) to this callback.
  app.listen(config.port, (error) => {
    if (error) {
      logger.fatal({ err: error }, 'Could not start the HTTP server');
      process.exit(1);
    }
    logger.info({ port: config.port }, 'Movie API listening');
  });
}

main();
