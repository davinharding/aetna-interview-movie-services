/**
 * Failure modes that real data cannot trigger on demand: a database throwing mid-request, or a
 * dependency becoming unreadable. Because createApp() receives its dependencies, these tests build
 * the app with fakes that fail, instead of needing debug flags in production code
 * (spec FM-26, FM-27, FM-28).
 */
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type { HealthCheck } from '../../src/modules/health/health.routes.js';
import { MoviesService } from '../../src/modules/movies/movies.service.js';
import { fakeMoviesRepository, fakeRatingsRepository } from '../helpers/fakes.js';
import { silentLogger } from '../helpers/test-app.js';

const SECRET_DETAIL = 'SQLITE_CORRUPT: database disk image is malformed at /var/data/movies.db';

const healthy: HealthCheck = { name: 'movies', check: async () => {} };

function appWith(service: MoviesService, healthChecks: HealthCheck[] = [healthy]) {
  return createApp({ logger: silentLogger, moviesService: service, healthChecks });
}

describe('a repository throws during a request (FM-26)', () => {
  const failingMovies = fakeMoviesRepository(undefined, {
    findAll: async () => {
      throw new Error(SECRET_DETAIL);
    },
  });
  const app = appWith(new MoviesService(failingMovies, fakeRatingsRepository()));

  it('returns a generic 500 envelope with the request id', async () => {
    const res = await request(app).get('/api/v1/movies').set('X-Request-Id', 'incident-42');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message:
          'Something went wrong on our side. Please retry; if it keeps happening, share this requestId with support.',
        requestId: 'incident-42',
      },
    });
  });

  it('logs the full error with the request id, so support can find what the client was not told', async () => {
    const lines: string[] = [];
    const logger = pino({ level: 'info' }, { write: (line: string) => lines.push(line) });
    const logged = createApp({
      logger,
      moviesService: new MoviesService(failingMovies, fakeRatingsRepository()),
      healthChecks: [healthy],
    });

    await request(logged).get('/api/v1/movies').set('X-Request-Id', 'incident-43');

    type LogLine = {
      level: number;
      req?: { id: string };
      err?: { message: string; stack: string };
    };
    const entry = lines
      .map((line) => JSON.parse(line) as LogLine)
      .find((line) => line.err?.message === SECRET_DETAIL);
    expect(entry).toMatchObject({ level: 50, req: { id: 'incident-43' } });
    expect(entry?.err?.stack).toContain(SECRET_DETAIL);
  });
});

describe('the ratings database fails during a details call (FM-28)', () => {
  const failingRatings = fakeRatingsRepository(
    {},
    {
      getAverageRating: async () => {
        throw new Error(SECRET_DETAIL);
      },
    },
  );
  const app = appWith(new MoviesService(fakeMoviesRepository(), failingRatings));

  it('fails loudly with a 500 instead of claiming the movie has no ratings', async () => {
    const res = await request(app).get('/api/v1/movies/tt0113101');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
  });
});

describe('a dependency becomes unreadable (FM-27)', () => {
  const brokenRatings: HealthCheck = {
    name: 'ratings',
    check: async () => {
      throw new Error(SECRET_DETAIL);
    },
  };
  const app = appWith(new MoviesService(fakeMoviesRepository(), fakeRatingsRepository()), [
    healthy,
    brokenRatings,
  ]);

  it('reports 503 and names the failing check without exposing why', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'unavailable',
      checks: { movies: 'ok', ratings: 'failed' },
    });
    expect(res.text).not.toContain('SQLITE');
  });
});
