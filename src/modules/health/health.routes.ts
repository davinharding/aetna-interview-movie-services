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

/**
 * One dependency /health reports on. The composition root (src/container.ts) builds these from the
 * repositories' ping() methods, so this file knows nothing about SQLite or table names.
 */
export interface HealthCheck {
  name: string;
  /** Resolves when the dependency is usable; throws or rejects when it is not. */
  check: () => Promise<void>;
}

type CheckStatus = 'ok' | 'failed';

export function createHealthRouter(checks: HealthCheck[]): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    // Every check runs, in parallel, so the response names each failing dependency, not just the first.
    const entries = await Promise.all(
      checks.map(async ({ name, check }): Promise<[string, CheckStatus]> => {
        try {
          await check();
          return [name, 'ok'];
        } catch (err) {
          req.log.error({ err, check: name }, 'Health check failed');
          return [name, 'failed'];
        }
      }),
    );

    const healthy = entries.every(([, status]) => status === 'ok');
    res
      .status(healthy ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({ status: healthy ? 'ok' : 'unavailable', checks: Object.fromEntries(entries) });
  });

  return router;
}
