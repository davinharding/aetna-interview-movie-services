/**
 * Process entrypoint: load config, build dependencies, start the HTTP server, and shut down cleanly.
 *
 * Startup fails fast: bad config or a missing database exits with code 1 and a clear message
 * before the server accepts any traffic.
 *
 * Shutdown is graceful (12-factor, factor IX: disposability). On SIGTERM (what ECS, Kubernetes and
 * most process managers send) or SIGINT (Ctrl+C), the server stops accepting connections, lets in-flight
 * requests finish, closes the databases, and exits 0. A timer forces exit if that takes too long.
 */
import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config/env.js';
import { buildContainer } from './container.js';
import { createLogger } from './shared/logging/logger.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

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

  const app = createApp({
    logger,
    moviesService: container.moviesService,
    healthChecks: container.healthChecks,
  });

  // Express 5 passes listen errors (e.g. port already in use) to this callback.
  const server = app.listen(config.port, (error) => {
    if (error) {
      logger.fatal({ err: error }, 'Could not start the HTTP server');
      process.exit(1);
    }
    logger.info({ port: config.port }, 'Movie API listening');
  });

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');

    // unref() so this timer alone does not keep the process alive once everything has closed.
    setTimeout(() => {
      logger.error('Shutdown timed out; forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    // close() stops new connections and waits for in-flight requests (and closes idle keep-alive
    // sockets). Only then are the databases closed, so no request loses its connection mid-query.
    server.close((error) => {
      container.close();
      if (error) logger.error({ err: error }, 'Error while closing the HTTP server');
      process.exit(error ? 1 : 0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
