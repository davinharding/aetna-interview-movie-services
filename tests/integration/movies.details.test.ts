/** GET /api/v1/movies/:imdbId — story "Movie Details" (spec UP-05..07, FM-11, FM-12, FM-14, FM-20). */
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

describe('GET /api/v1/movies/:imdbId', () => {
  it('returns every field the story lists (UP-05)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/tt0113101');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      imdbId: 'tt0113101',
      title: 'Four Rooms',
      releaseDate: '1995-12-09',
      budget: '$4,000,000',
      runtime: 98,
      genres: ['Crime', 'Comedy'],
      productionCompanies: ['Miramax Films', 'A Band Apart'],
      // FM-20: the language column is empty for every row in the provided data.
      originalLanguage: null,
    });
    expect(res.body.description).toMatch(/^It's Ted the Bellhop's first night/);
    expect(Object.keys(res.body).sort()).toEqual(
      [
        'averageRating',
        'budget',
        'description',
        'genres',
        'imdbId',
        'originalLanguage',
        'productionCompanies',
        'releaseDate',
        'runtime',
        'title',
      ].sort(),
    );
  });

  it('includes the average rating from the ratings database (UP-06)', async () => {
    const [fourRooms, millionDollarHotel] = await Promise.all([
      request(ctx.app).get('/api/v1/movies/tt0113101'),
      request(ctx.app).get('/api/v1/movies/tt0120753'),
    ]);
    expect(fourRooms.body.averageRating).toBe(3.27);
    expect(millionDollarHotel.body.averageRating).toBe(4.49);
  });

  it('returns averageRating null for a movie with no ratings (UP-07)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/tt0105695');
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Unforgiven');
    expect(res.body.averageRating).toBeNull();
  });

  it('recovers company names from malformed JSON in the source (FM-18)', async () => {
    // Man of Marble's productionCompanies value is invalid JSON (unescaped quotes in a name):
    // [{"name": "Film Polski Film Agency", "id": 52}, {"name": "Zespól Filmowy "X"", "id": 6804}]
    const res = await request(ctx.app).get('/api/v1/movies/tt0075902');
    expect(res.status).toBe(200);
    expect(res.body.productionCompanies).toEqual(['Film Polski Film Agency', 'Zespól Filmowy "X"']);
  });

  it('returns 404 for a well-formed id that does not exist (FM-12)', async () => {
    const res = await request(ctx.app).get('/api/v1/movies/tt9999999');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({
      code: 'MOVIE_NOT_FOUND',
      message: 'No movie found with IMDb id tt9999999.',
    });
  });

  it.each(['abc', 'tt12', '1234567', 'tt123456789'])(
    'returns 400 for a malformed id %j (FM-11)',
    async (id) => {
      const res = await request(ctx.app).get(`/api/v1/movies/${id}`);
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('imdbId');
    },
  );
});
