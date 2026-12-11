import { describe, expect, it } from 'vitest';
import { MoviesService } from '../../../src/modules/movies/movies.service.js';
import { NotFoundError } from '../../../src/shared/errors/app-error.js';
import { fakeMoviesRepository, fakeRatingsRepository, fourRoomsRow } from '../../helpers/fakes.js';

describe('MoviesService.list', () => {
  it('maps rows and wraps them in the pagination envelope', async () => {
    const service = new MoviesService(fakeMoviesRepository(), fakeRatingsRepository());
    const page = await service.list(1);
    expect(page.pagination).toEqual({ page: 1, pageSize: 50, totalItems: 1, totalPages: 1 });
    expect(page.data[0]?.budget).toBe('$4,000,000');
  });
});

describe('MoviesService.getDetails', () => {
  it('combines the movie with its average rating, rounded to 2 decimals', async () => {
    const service = new MoviesService(
      fakeMoviesRepository(),
      fakeRatingsRepository({ [fourRoomsRow.movieId]: 3.178571 }),
    );
    expect(await service.getDetails('tt0113101')).toEqual({
      imdbId: 'tt0113101',
      title: 'Four Rooms',
      description: "It's Ted the Bellhop's first night on the job.",
      releaseDate: '1995-12-09',
      budget: '$4,000,000',
      runtime: 98,
      averageRating: 3.18,
      genres: ['Crime', 'Comedy'],
      originalLanguage: null,
      productionCompanies: ['Miramax Films'],
    });
  });

  it('returns averageRating null when the movie has no ratings (FM-23)', async () => {
    const service = new MoviesService(fakeMoviesRepository(), fakeRatingsRepository());
    expect((await service.getDetails('tt0113101')).averageRating).toBeNull();
  });

  it('turns a blank runtime and overview into null (FM-17)', async () => {
    const row = { ...fourRoomsRow, runtime: '', overview: '' };
    const service = new MoviesService(fakeMoviesRepository([row]), fakeRatingsRepository());
    const details = await service.getDetails('tt0113101');
    expect(details.runtime).toBeNull();
    expect(details.description).toBeNull();
  });

  it('throws MOVIE_NOT_FOUND for an unknown IMDb id', async () => {
    const service = new MoviesService(fakeMoviesRepository(), fakeRatingsRepository());
    await expect(service.getDetails('tt9999999')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'MOVIE_NOT_FOUND',
      status: 404,
    });
  });

  it('does not look up ratings when the movie does not exist', async () => {
    let ratingsCalls = 0;
    const ratings = fakeRatingsRepository(
      {},
      {
        getAverageRating: async () => {
          ratingsCalls += 1;
          return null;
        },
      },
    );
    const service = new MoviesService(fakeMoviesRepository(), ratings);
    await expect(service.getDetails('tt9999999')).rejects.toBeInstanceOf(NotFoundError);
    expect(ratingsCalls).toBe(0);
  });
});

describe('MoviesService.listByYear', () => {
  it('passes year and order through to the repository', async () => {
    const calls: unknown[][] = [];
    const movies = fakeMoviesRepository(undefined, {
      findByYear: async (...args) => {
        calls.push(args);
        return { items: [], totalItems: 0 };
      },
    });
    const service = new MoviesService(movies, fakeRatingsRepository());
    await service.listByYear(1995, 'desc', 3);
    expect(calls).toEqual([[1995, 'desc', { page: 3, limit: 50, offset: 100 }]]);
  });
});
