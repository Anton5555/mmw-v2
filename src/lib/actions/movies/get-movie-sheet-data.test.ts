import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getSeenMovieIds: vi.fn(),
  getMam: vi.fn(),
  getList: vi.fn(),
  getYearTop: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/movie-seen', () => ({ getSeenMovieIds: mocks.getSeenMovieIds }));
vi.mock('@/lib/api/movie-detail', () => ({
  getMamMovieDetailData: mocks.getMam,
  getListMovieDetailData: mocks.getList,
  getYearTopMovieDetailData: mocks.getYearTop,
}));

import { getMovieSheetDataAction } from './get-movie-sheet-data';

const detail = (id: number) => ({
  movie: { id, rank: 1 },
  otherLists: [],
  yearTopSummary: [],
  director: undefined,
  genre: undefined,
  watchProviders: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.getSeenMovieIds.mockResolvedValue([7]);
  mocks.getMam.mockImplementation(async (id: number) => detail(id));
});

describe('getMovieSheetDataAction seen', () => {
  it('reads seen ids for the session user and flags membership', async () => {
    const seen = await getMovieSheetDataAction(7, 'mam');
    const unseen = await getMovieSheetDataAction(8, 'mam');
    expect(mocks.getSeenMovieIds).toHaveBeenCalledWith('u1');
    expect(seen?.seen).toBe(true);
    expect(unseen?.seen).toBe(false);
  });

  it('rejects unauthenticated callers without reading seen ids', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(getMovieSheetDataAction(7, 'mam')).rejects.toThrow();
    expect(mocks.getSeenMovieIds).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, 2_147_483_648])('returns null for movieId %s', async (id) => {
    await expect(getMovieSheetDataAction(id, 'mam')).resolves.toBeNull();
    expect(mocks.getMam).not.toHaveBeenCalled();
  });

  it('returns null for an unknown kind', async () => {
    await expect(
      getMovieSheetDataAction(7, 'nope' as unknown as 'mam')
    ).resolves.toBeNull();
  });
});
