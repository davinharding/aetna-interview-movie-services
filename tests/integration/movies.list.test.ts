/** GET /api/v1/movies — story "List All Movies" (spec UP-01..04, FM-01, FM-02). */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildRealApp } from '../helpers/test-app.js';

type App = ReturnType<typeof buildRealApp>;
let ctx: App;

beforeAll(() => {
  ctx = buildRealApp();
});
afterAll(() => {
  ctx.close();
});

describe('GET /api/v1/movies', () => {
  it('returns the first 50 movies with totals (UP-01)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.pagination).toEqual({
      page: 1,
      pageSize: 50,
      totalItems: 45430,
      totalPages: 909,
    });
    expect(res.body.data).toHaveLength(50);
    // Exactly the columns the story asks for: imdb id, title, genres, release date, budget.
    expect(Object.keys(res.body.data[0]).sort()).toEqual(
      ['budget', 'genres', 'imdbId', 'releaseDate', 'title'].sort(),
    );
  });

  it('shows budget in dollars and genres as names', async () => {
    const res = await request(ctx.app).get('/api/v1/movies');
    const fourRooms = res.body.data.find((m: { imdbId: string }) => m.imdbId === 'tt0113101');
    expect(fourRooms).toEqual({
      imdbId: 'tt0113101',
      title: 'Four Rooms',
      genres: ['Crime', 'Comedy'],
      releaseDate: '1995-12-09',
      budget: '$4,000,000',
    });
  });

  it('returns a different, non-overlapping set on page 2 (UP-02)', async () => {
    const [page1, page2] = await Promise.all([
      request(ctx.app).get('/api/v1/movies?page=1'),
      request(ctx.app).get('/api/v1/movies?page=2'),
    ]);
    const ids1 = new Set(page1.body.data.map((m: { imdbId: string }) => m.imdbId));
    expect(page2.body.pagination.page).toBe(2);
    expect(page2.body.data).toHaveLength(50);
    expect(page2.body.data.some((m: { imdbId: string }) => ids1.has(m.imdbId))).toBe(false);
  });

  it('returns the remaining 30 movies on the last page (UP-03)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies?page=909');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(30);
  });

  it('returns an empty page with real totals past the end (UP-04, FM-04)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies?page=910');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination.totalItems).toBe(45430);
  });

  it.each(['0', '-1', '1.5', 'abc', ''])('rejects page=%j with a 400 (FM-01)', async (page) => {
    const res = await request(ctx.app).get(`/api/v1/movies?page=${page}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('page');
  });

  it('rejects a repeated page param (FM-02)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies?page=1&page=2');
    expect(res.status).toBe(400);
  });

  it('ignores unknown query params', async () => {
    const res = await request(ctx.app).get('/api/v1/movies?utm_source=test');
    expect(res.status).toBe(200);
  });
});
