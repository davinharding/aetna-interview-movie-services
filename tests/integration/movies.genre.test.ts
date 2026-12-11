/** GET /api/v1/movies/genre/:genre — story "Movies By Genre" (spec UP-11, UP-12, FM-08..10, FM-13). */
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

describe('GET /api/v1/movies/genre/:genre', () => {
  it('lists movies in the genre, 50 per page (UP-11)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/genre/Drama');

    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({
      page: 1,
      pageSize: 50,
      totalItems: 20243,
      totalPages: 405,
    });
    expect(res.body.data).toHaveLength(50);
    expect(res.body.data.every((m: { genres: string[] }) => m.genres.includes('Drama'))).toBe(true);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(
      ['budget', 'genres', 'imdbId', 'releaseDate', 'title'].sort(),
    );
  });

  it('matches multi-word genres case-insensitively (UP-12, FM-09)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/genre/science%20fiction');
    expect(res.status).toBe(200);
    expect(res.body.pagination.totalItems).toBe(3042);
    expect(
      res.body.data.every((m: { genres: string[] }) => m.genres.includes('Science Fiction')),
    ).toBe(true);
  });

  it('trims surrounding spaces (FM-09)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/genre/%20Drama%20');
    expect(res.body.pagination.totalItems).toBe(20243);
  });

  it('pages through the genre', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/genre/Western?page=2');
    expect(res.status).toBe(200);
    expect(res.body.pagination).toMatchObject({ page: 2, totalItems: 1042 });
  });

  it('returns an empty page for an unknown genre (FM-08)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/genre/Nope');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination.totalItems).toBe(0);
  });

  it('does not match a partial genre name', async () => {
    // "Science" alone is not a genre; LIKE '%Science%' would have matched "Science Fiction".
    const res = await request(ctx.app).get('/api/v1/movies/genre/Science');
    expect(res.body.pagination.totalItems).toBe(0);
  });

  it('treats SQL in the genre as plain text (FM-13)', async () => {
    const res = await request(ctx.app).get(
      `/api/v1/movies/genre/${encodeURIComponent("' OR 1=1 --")}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.pagination.totalItems).toBe(0);
  });

  it.each([encodeURIComponent('   '), 'x'.repeat(51)])(
    'rejects an empty or over-long genre (FM-10)',
    async (genre) => {
      const res = await request(ctx.app).get(`/api/v1/movies/genre/${genre}`);
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('genre');
    },
  );

  it('rejects an invalid page', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/genre/Drama?page=0');
    expect(res.status).toBe(400);
  });
});
