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
import { NO_MOVIE_FILTERS } from '@/lib/movie-filters';

const base = { listId: 4, take: 20, loadedIds: [1, 2] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.getSeenMovieIds.mockResolvedValue([5, 6]);
  mocks.getListMovies.mockResolvedValue({ movies: [], hasMore: false });
});

describe('loadMoreMoviesAction seen ids', () => {
  it('with hideSeen excludes the loaded ids and the session user seen ids', async () => {
    await loadMoreMoviesAction({ ...base, hideSeen: true });
    expect(mocks.getSeenMovieIds).toHaveBeenCalledWith('u1');
    expect(mocks.getListMovies).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, excludeMovieIds: [1, 2, 5, 6] })
    );
  });

  it('ignores client-sent skip and excludeMovieIds', async () => {
    const input = { ...base, hideSeen: false, skip: 40, excludeMovieIds: [9] };
    await loadMoreMoviesAction(input);
    expect(mocks.getSeenMovieIds).not.toHaveBeenCalled();
    expect(mocks.getListMovies).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, excludeMovieIds: [1, 2] })
    );
  });

  it.each([
    ['zero', [0]],
    ['a negative id', [-1]],
    ['a decimal', [1.5]],
    ['an id over INT4', [2_147_483_648]],
    ['a string', ['1']],
    ['more than 5000 ids', Array.from({ length: 5001 }, (_, i) => i + 1)],
    ['nothing', undefined],
  ])('rejects loaded ids with %s', async (_name, loadedIds) => {
    await expect(
      loadMoreMoviesAction({ ...base, loadedIds: loadedIds as number[] })
    ).resolves.toMatchObject({ ok: false });
    expect(mocks.getListMovies).not.toHaveBeenCalled();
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

describe('loadMoreMoviesAction filters', () => {
  const filters = { ...NO_MOVIE_FILTERS, genres: ['Comedy'], decades: ['1990'] };

  it('passes the title and filters to the query', async () => {
    await loadMoreMoviesAction({ ...base, title: 'heat', filters });
    expect(mocks.getListMovies).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'heat', filters })
    );
  });

  it.each([
    { ...NO_MOVIE_FILTERS, genres: 'Comedy' },
    { ...NO_MOVIE_FILTERS, decades: ['x'] },
    { ...NO_MOVIE_FILTERS, length: 'eterna' },
  ])('refuses a wrong type: %o', async (wrong) => {
    await expect(
      loadMoreMoviesAction({ ...base, filters: wrong as unknown as typeof filters })
    ).resolves.toMatchObject({ ok: false });
    expect(mocks.getListMovies).not.toHaveBeenCalled();
  });
});
