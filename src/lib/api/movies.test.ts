import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const tx = {
    genre: { createMany: vi.fn(), findMany: vi.fn() },
    director: { createMany: vi.fn(), findMany: vi.fn() },
    country: { createMany: vi.fn(), findMany: vi.fn() },
    movie: { create: vi.fn() },
    movieGenre: { createMany: vi.fn() },
    movieDirector: { createMany: vi.fn() },
    movieCountry: { createMany: vi.fn() },
  };
  return {
    tx,
    prisma: {
      movie: { findUnique: vi.fn(), findMany: vi.fn() },
      genre: { findMany: vi.fn() },
      director: { findMany: vi.fn() },
      country: { findMany: vi.fn() },
      $transaction: vi.fn(),
    },
    getMovieById: vi.fn(),
    getMovieDetailsFull: vi.fn(),
    getImdbIdByTmdbId: vi.fn(),
    searchMoviesCached: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/tmdb', () => ({
  getMovieById: mocks.getMovieById,
  getMovieDetailsFull: mocks.getMovieDetailsFull,
  getImdbIdByTmdbId: mocks.getImdbIdByTmdbId,
  searchMoviesCached: mocks.searchMoviesCached,
}));

import {
  findOrCreateMovieByImdbId,
  importMovieByTmdbId,
  searchTmdbMovies,
} from './movies';

const tmdbMovie = {
  id: 949,
  title: 'Heat',
  original_title: 'Heat (orig)',
  original_language: 'en',
  release_date: '1995-12-15',
  poster_path: 'https://image.tmdb.org/t/p/original/heat.jpg',
  imdbId: 'tt0113277',
};

const card = { id: 1, title: 'Heat', imdbId: 'tt0113277', tmdbId: 949 };
const uniqueViolation = () => Object.assign(new Error('unique'), { code: 'P2002' });

beforeEach(() => {
  mocks.prisma.$transaction.mockImplementation(async (cb: (tx: typeof mocks.tx) => unknown) => cb(mocks.tx));
  mocks.tx.movie.create.mockResolvedValue(card);
  mocks.getMovieById.mockResolvedValue(tmdbMovie);
  mocks.getMovieDetailsFull.mockResolvedValue({ genres: [], directors: [], countries: [], tmdbId: 949 });
});

describe('findOrCreateMovieByImdbId', () => {
  describe('creating a new movie', () => {
    beforeEach(() => {
      mocks.prisma.movie.findUnique.mockResolvedValue(null);
    });

    it('maps TMDB fields onto the new row', async () => {
      await findOrCreateMovieByImdbId('tt0113277');

      expect(mocks.tx.movie.create.mock.calls[0][0].data).toEqual({
        title: 'Heat',
        originalTitle: 'Heat (orig)',
        originalLanguage: 'en',
        releaseDate: new Date('1995-12-15'),
        letterboxdUrl: 'https://letterboxd.com/tmdb/949',
        imdbId: 'tt0113277',
        posterUrl: 'https://image.tmdb.org/t/p/original/heat.jpg',
        tmdbId: 949,
      });
    });

    it('tolerates a missing poster and release date', async () => {
      mocks.getMovieById.mockResolvedValue({ ...tmdbMovie, poster_path: '', release_date: '' });
      await findOrCreateMovieByImdbId('tt0113277');
      const { posterUrl, releaseDate } = mocks.tx.movie.create.mock.calls[0][0].data;
      expect(posterUrl).toBe('');
      expect(releaseDate).toBeInstanceOf(Date);
      expect(Number.isNaN(releaseDate.getTime())).toBe(false);
    });
  });

  describe('concurrent creation (unique violation)', () => {
    beforeEach(() => {
      mocks.prisma.$transaction.mockRejectedValue(uniqueViolation());
    });

    it('rethrows when the conflicting row cannot be found', async () => {
      mocks.prisma.movie.findUnique.mockResolvedValue(null);
      await expect(findOrCreateMovieByImdbId('tt0113277')).rejects.toMatchObject({ code: 'P2002' });
    });
  });

  it('rethrows other database errors without re-reading', async () => {
    mocks.prisma.movie.findUnique.mockResolvedValue(null);
    mocks.prisma.$transaction.mockRejectedValue(new Error('db down'));
    await expect(findOrCreateMovieByImdbId('tt0113277')).rejects.toThrow('db down');
    expect(mocks.prisma.movie.findUnique).toHaveBeenCalledTimes(1);
  });
});

describe('searchTmdbMovies', () => {
  const hit = (id: number) => ({
    id,
    title: `T${id}`,
    original_title: `O${id}`,
    release_date: '2000-01-01',
    original_language: 'en',
    poster_path: '/p.jpg',
  });

  it('maps results, including ones we already have', async () => {
    mocks.searchMoviesCached.mockResolvedValue([hit(1), hit(2)]);
    const results = await searchTmdbMovies('heat');
    expect(results?.map((r) => r.tmdbId)).toEqual([1, 2]);
    expect(results?.[1]).toEqual({
      tmdbId: 2,
      title: 'T2',
      originalTitle: 'O2',
      releaseDate: '2000-01-01',
      posterUrl: 'https://image.tmdb.org/t/p/w185/p.jpg',
    });
  });

  it('caps at 8 results', async () => {
    mocks.searchMoviesCached.mockResolvedValue(
      Array.from({ length: 15 }, (_, i) => hit(i + 1))
    );
    expect(await searchTmdbMovies('heat')).toHaveLength(8);
  });

  it('returns null when TMDB fails', async () => {
    mocks.searchMoviesCached.mockResolvedValue(null);
    expect(await searchTmdbMovies('heat')).toBeNull();
  });
});

describe('importMovieByTmdbId', () => {
  it('returns the existing row when the tmdbId is known', async () => {
    mocks.prisma.movie.findUnique.mockResolvedValue(card);
    expect(await importMovieByTmdbId(949)).toEqual({ ok: true, movie: card });
    expect(mocks.getImdbIdByTmdbId).not.toHaveBeenCalled();
  });

  it('fails with a Spanish error when TMDB has no IMDb id', async () => {
    mocks.prisma.movie.findUnique.mockResolvedValue(null);
    mocks.getImdbIdByTmdbId.mockResolvedValue(null);
    expect(await importMovieByTmdbId(949)).toEqual({
      ok: false,
      error: 'Esta película no tiene ID de IMDb en TMDB, no la podemos agregar.',
    });
  });

  it('imports through the IMDb id otherwise', async () => {
    mocks.prisma.movie.findUnique.mockResolvedValue(null);
    mocks.getImdbIdByTmdbId.mockResolvedValue('tt0113277');
    expect(await importMovieByTmdbId(949)).toEqual({ ok: true, movie: card });
    expect(mocks.getMovieById).toHaveBeenCalledWith('tt0113277');
  });
});
