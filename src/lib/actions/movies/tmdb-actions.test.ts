import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  searchTmdbMovies: vi.fn(),
  importMovieByTmdbId: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/movies', () => ({
  searchTmdbMovies: mocks.searchTmdbMovies,
  importMovieByTmdbId: mocks.importMovieByTmdbId,
}));

import { searchTmdbMoviesAction } from './search-tmdb';
import { importTmdbMovieAction } from './import-tmdb-movie';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1', role: 'member' } });
});

describe('searchTmdbMoviesAction', () => {
  it('refuses without a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await searchTmdbMoviesAction('heat')).ok).toBe(false);
    expect(mocks.searchTmdbMovies).not.toHaveBeenCalled();
  });

  it('rejects a query shorter than 3 characters', async () => {
    expect((await searchTmdbMoviesAction('he')).ok).toBe(false);
    expect((await searchTmdbMoviesAction('  h ')).ok).toBe(false);
    expect(mocks.searchTmdbMovies).not.toHaveBeenCalled();
  });

  it('returns results, and an error when TMDB fails', async () => {
    mocks.searchTmdbMovies.mockResolvedValueOnce([]);
    expect(await searchTmdbMoviesAction(' heat ')).toEqual({ ok: true, results: [] });
    expect(mocks.searchTmdbMovies).toHaveBeenCalledWith('heat');
    mocks.searchTmdbMovies.mockResolvedValueOnce(null);
    expect((await searchTmdbMoviesAction('heat')).ok).toBe(false);
  });
});

describe('importTmdbMovieAction', () => {
  it('refuses without a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await importTmdbMovieAction(949)).ok).toBe(false);
    expect(mocks.importMovieByTmdbId).not.toHaveBeenCalled();
  });

  it('rejects non-positive ids', async () => {
    expect((await importTmdbMovieAction(0)).ok).toBe(false);
    expect((await importTmdbMovieAction(-3)).ok).toBe(false);
    expect(mocks.importMovieByTmdbId).not.toHaveBeenCalled();
  });

  it('delegates a valid id', async () => {
    mocks.importMovieByTmdbId.mockResolvedValue({ ok: true, movie: { id: 1 } });
    expect(await importTmdbMovieAction(949)).toEqual({ ok: true, movie: { id: 1 } });
    expect(mocks.importMovieByTmdbId).toHaveBeenCalledWith(949);
  });
});
