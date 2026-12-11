/**
 * GET /health: tells a load balancer or orchestrator whether this instance can serve traffic.
 *
 * Each dependency registers a HealthCheck. All checks run on every call:
 *   200 { status: "ok",          checks: { movies: "ok", ratings: "ok" } }
 *   503 { status: "unavailable", checks: { movies: "ok", ratings: "failed" } }
 * A 503 makes the load balancer stop routing to a broken instance (spec FM-27). Failure details
 * go to the logs, not the response.
 *
 * Mounted outside /api/v1 on purpose: it is for infrastructure, not API clients, and should not
 * change when the API version does.
 */
import { Router } from 'express';
import type { SqliteDatabase } from '../../shared/db/sqlite.js';

export interface HealthCheck {
  name: string;
  /** Resolves when the dependency is usable; throws or rejects when it is not. */
  check(): Promise<void>;
}

/** A check that proves a SQLite file is still readable, by reading its schema table. */
export function sqliteHealthCheck(name: string, db: SqliteDatabase): HealthCheck {
  // `SELECT 1` alone would not touch the file; reading sqlite_master does.
  const probe = db.prepare('SELECT 1 FROM sqlite_master LIMIT 1');
  return {
    name,
    check: async () => {
      probe.get();
    },
  };
}

export function createHealthRouter(checks: HealthCheck[]): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const results = await Promise.allSettled(checks.map((c) => c.check()));

    const status: Record<string, 'ok' | 'failed'> = {};
    results.forEach((result, i) => {
      const name = checks[i]!.name;
      status[name] = result.status === 'fulfilled' ? 'ok' : 'failed';
      if (result.status === 'rejected') {
        req.log.error({ err: result.reason, check: name }, 'Health check failed');
      }
    });

    const healthy = results.every((r) => r.status === 'fulfilled');
    res
      .status(healthy ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({ status: healthy ? 'ok' : 'unavailable', checks: status });
  });

  return router;
}
