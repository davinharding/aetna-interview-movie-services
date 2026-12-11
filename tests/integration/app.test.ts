/** App-wide behavior: health, request ids, 404s, security headers (spec UP-13, UP-14, FM-15, FM-30..34). */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildRealApp } from '../helpers/test-app.js';

let ctx: ReturnType<typeof buildRealApp>;

beforeAll(() => {
  ctx = buildRealApp();
});
afterAll(() => {
  ctx.close();
});

describe('GET /health', () => {
  it('reports ok when both databases are readable (UP-13)', async () => {
    const res = await request(ctx.app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', checks: { movies: 'ok', ratings: 'ok' } });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('request ids', () => {
  it('echoes a safe X-Request-Id back to the caller (UP-14)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies').set('X-Request-Id', 'abc-123');
    expect(res.headers['x-request-id']).toBe('abc-123');
  });

  it('generates a UUID when none is sent', async () => {
    const res = await request(ctx.app).get('/api/v1/movies');
    expect(res.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('replaces an unsafe or oversized id with a fresh one (FM-31)', async () => {
    for (const unsafe of ['has spaces', 'x'.repeat(129), 'semi;colon']) {
      const res = await request(ctx.app).get('/api/v1/movies').set('X-Request-Id', unsafe);
      expect(res.headers['x-request-id']).not.toBe(unsafe);
    }
  });

  it('puts the same id in error bodies, so clients can quote it to support (FM-30)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies?page=0').set('X-Request-Id', 'trace-1');
    expect(res.body.error.requestId).toBe('trace-1');
  });
});

describe('unmatched routes', () => {
  it('returns a JSON 404 for an unknown path (FM-15)', async () => {
    const res = await request(ctx.app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({
      code: 'ROUTE_NOT_FOUND',
      message: 'No route for GET /api/v1/nope. See the README for available endpoints.',
    });
  });

  it('returns a JSON 404 for an unsupported method (FM-15)', async () => {
    const res = await request(ctx.app).post('/api/v1/movies');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('treats /movies/year with no year as a malformed IMDb id (FM-14)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/year');
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('imdbId');
  });

  it('returns a JSON 400 for a malformed percent-encoding (FM-34)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/genre/%E0%A4%A');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('security headers (FM-33)', () => {
  it('does not advertise Express and sets helmet headers', async () => {
    const res = await request(ctx.app).get('/api/v1/movies');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
  });
});
