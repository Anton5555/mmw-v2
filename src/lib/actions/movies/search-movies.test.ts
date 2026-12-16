import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  searchMovies: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('@/lib/api/movie-search', () => ({
  searchMovies: mocks.searchMovies,
}));

import { searchMoviesAction } from './search-movies';

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.searchMovies.mockResolvedValue([]);
});

describe('searchMoviesAction', () => {
  it('returns ok: false when unauthenticated, without searching', async () => {
    mocks.getSession.mockResolvedValue(null);

    const res = await searchMoviesAction('heat');

    expect(res.ok).toBe(false);
    expect(mocks.searchMovies).not.toHaveBeenCalled();
  });

  it('returns empty results for a 1-character query without hitting the DB', async () => {
    expect(await searchMoviesAction(' h ')).toEqual({ ok: true, results: [] });
    expect(mocks.searchMovies).not.toHaveBeenCalled();
  });

  it('returns the search results', async () => {
    const results = [{ id: 1, title: 'Heat' }];
    mocks.searchMovies.mockResolvedValue(results);

    expect(await searchMoviesAction('heat')).toEqual({ ok: true, results });
  });

  it('returns ok: false when the search throws', async () => {
    mocks.searchMovies.mockRejectedValue(new Error('db down'));

    const res = await searchMoviesAction('heat');

    expect(res.ok).toBe(false);
  });
});
