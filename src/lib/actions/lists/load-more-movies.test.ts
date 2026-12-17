import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getSeenMovieIds: vi.fn(),
  getListMovies: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/movie-seen', () => ({ getSeenMovieIds: mocks.getSeenMovieIds }));
vi.mock('@/lib/api/lists', async (importOriginal) => ({
  listMoviesSchema: (await importOriginal<typeof import('@/lib/api/lists')>())
    .listMoviesSchema,
  getListMovies: mocks.getListMovies,
}));

import { loadMoreMoviesAction } from './load-more-movies';

const base = { listId: 4, skip: 0, take: 20 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.getSeenMovieIds.mockResolvedValue([5, 6]);
  mocks.getListMovies.mockResolvedValue({ movies: [], hasMore: false });
});

describe('loadMoreMoviesAction seen ids', () => {
  it('hideSeen uses the session user ids as excludeMovieIds', async () => {
    await loadMoreMoviesAction({ ...base, hideSeen: true });
    expect(mocks.getSeenMovieIds).toHaveBeenCalledWith('u1');
    expect(mocks.getListMovies).toHaveBeenCalledWith(
      expect.objectContaining({ excludeMovieIds: [5, 6] })
    );
  });

  it('ignores client-sent excludeMovieIds when hideSeen is off', async () => {
    await loadMoreMoviesAction({ ...base, hideSeen: false, excludeMovieIds: [1, 2] });
    expect(mocks.getSeenMovieIds).not.toHaveBeenCalled();
    expect(mocks.getListMovies).toHaveBeenCalledWith(
      expect.objectContaining({ excludeMovieIds: undefined })
    );
  });

  it('rejects a non-boolean hideSeen', async () => {
    await expect(
      loadMoreMoviesAction({ ...base, hideSeen: 'yes' as unknown as boolean })
    ).resolves.toMatchObject({ ok: false });
  });

  it('rejects unauthenticated callers without reading seen ids', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(loadMoreMoviesAction({ ...base, hideSeen: true })).resolves.toMatchObject({ ok: false });
    expect(mocks.getSeenMovieIds).not.toHaveBeenCalled();
  });
});
