/** GET /api/v1/movies/year/:year — story "Movies By Year" (spec UP-08..10, FM-05..07). */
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

const dates = (body: { data: { releaseDate: string }[] }) => body.data.map((m) => m.releaseDate);
const isSorted = (values: string[], direction: 'asc' | 'desc') =>
  values.every(
    (v, i) => i === 0 || (direction === 'asc' ? values[i - 1]! <= v : values[i - 1]! >= v),
  );

describe('GET /api/v1/movies/year/:year', () => {
  it('lists that year in chronological order by default (UP-08)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/year/1995');

    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 50, totalItems: 598, totalPages: 12 });
    expect(res.body.data).toHaveLength(50);
    expect(dates(res.body).every((d) => d.startsWith('1995-'))).toBe(true);
    expect(isSorted(dates(res.body), 'asc')).toBe(true);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(
      ['budget', 'genres', 'imdbId', 'releaseDate', 'title'].sort(),
    );
  });

  it('sorts newest first with order=desc (UP-09)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/year/1995?order=desc');

    expect(res.status).toBe(200);
    expect(res.body.pagination.totalItems).toBe(598);
    expect(isSorted(dates(res.body), 'desc')).toBe(true);
    expect(res.body.data[0]).toMatchObject({ imdbId: 'tt0114272', title: 'Restoration' });
  });

  it('pages through descending results (UP-10)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/year/1995?order=desc&page=12');
    expect(res.body.data).toHaveLength(48); // 598 - 11 * 50
    expect(isSorted(dates(res.body), 'desc')).toBe(true);
  });

  it('keeps the order across the page boundary', async () => {
    const [page1, page2] = await Promise.all([
      request(ctx.app).get('/api/v1/movies/year/1995?page=1'),
      request(ctx.app).get('/api/v1/movies/year/1995?page=2'),
    ]);
    expect(isSorted([...dates(page1.body), ...dates(page2.body)], 'asc')).toBe(true);
  });

  it('accepts order in any case (FM-07)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/year/1995?order=DESC');
    expect(res.status).toBe(200);
    expect(res.body.data[0].imdbId).toBe('tt0114272');
  });

  it('returns an empty page for a valid year with no movies', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/year/1800');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination).toMatchObject({ totalItems: 0, totalPages: 0 });
  });

  it.each(['abc', '95', '19955', '1700', '2101', '1995.0'])(
    'rejects year %j with a 400 (FM-05)',
    async (year) => {
      const res = await request(ctx.app).get(`/api/v1/movies/year/${year}`);
      expect(res.status).toBe(400);
      expect(res.body.error.details[0]).toEqual({
        path: 'year',
        message: 'year must be a 4-digit year between 1800 and 2100',
      });
    },
  );

  it.each(['sideways', '', 'asc&order=desc'])(
    'rejects order=%j with a 400 (FM-06)',
    async (order) => {
      const res = await request(ctx.app).get(`/api/v1/movies/year/1995?order=${order}`);
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('order');
    },
  );
});
