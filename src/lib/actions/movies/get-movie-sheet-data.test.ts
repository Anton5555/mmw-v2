import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getSeenMovieIds: vi.fn(),
  getMam: vi.fn(),
  getList: vi.fn(),
  getYearTop: vi.fn(),
  getMoviePrimaryHref: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/movie-seen', () => ({ getSeenMovieIds: mocks.getSeenMovieIds }));
vi.mock('@/lib/api/movie-detail', () => ({
  getMamMovieDetailData: mocks.getMam,
  getListMovieDetailData: mocks.getList,
  getYearTopMovieDetailData: mocks.getYearTop,
}));
vi.mock('@/lib/api/movie-search', () => ({
  getMoviePrimaryHref: mocks.getMoviePrimaryHref,
}));

import { getMovieSheetDataAction } from './get-movie-sheet-data';

/** Unwraps the action result: sheet data, or null when there is none. */
async function load(...args: Parameters<typeof getMovieSheetDataAction>) {
  const result = await getMovieSheetDataAction(...args);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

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
    const seen = await load(7, 'mam');
    const unseen = await load(8, 'mam');
    expect(mocks.getSeenMovieIds).toHaveBeenCalledWith('u1');
    expect(seen?.seen).toBe(true);
    expect(unseen?.seen).toBe(false);
  });

  it('rejects unauthenticated callers without reading seen ids', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(getMovieSheetDataAction(7, 'mam')).resolves.toMatchObject({ ok: false });
    expect(mocks.getSeenMovieIds).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, 2_147_483_648])('returns null for movieId %s', async (id) => {
    await expect(load(id, 'mam')).resolves.toBeNull();
    expect(mocks.getMam).not.toHaveBeenCalled();
  });

  it('returns null for an unknown kind', async () => {
    await expect(
      load(7, 'nope' as unknown as 'mam')
    ).resolves.toBeNull();
  });

  it('returns null for a non-numeric listId without loading anything', async () => {
    await expect(load(1, 'list', 'abc')).resolves.toBeNull();
    expect(mocks.getList).not.toHaveBeenCalled();
  });
});

describe('getMovieSheetDataAction context fallback', () => {
  it('sheet data for a movie without MAM picks opened on a MAM-context page loads instead of failing', async () => {
    mocks.getMam.mockResolvedValue(null);
    mocks.getYearTop.mockResolvedValue(detail(5));
    mocks.getMoviePrimaryHref.mockResolvedValue('/lists/movie/5?listId=3');

    const data = await load(5, 'mam');

    expect(data).not.toBeNull();
    expect(data?.movie.id).toBe(5);
    expect(data?.fullPageHref).toBe('/lists/movie/5?listId=3');
    expect(mocks.getYearTop).toHaveBeenCalledWith(5);
  });

  it('keeps the page context (no fullPageHref override) when the MAM movie has picks', async () => {
    const data = await load(7, 'mam');

    expect(data?.fullPageHref).toBeUndefined();
    expect(mocks.getYearTop).not.toHaveBeenCalled();
  });

  it('returns null when the movie does not exist at all', async () => {
    mocks.getMam.mockResolvedValue(null);
    mocks.getYearTop.mockResolvedValue(null);

    expect(await load(99, 'mam')).toBeNull();
  });

  it('on a list page, a movie outside that list gets its primary-home href', async () => {
    mocks.getList.mockResolvedValue({ ...detail(8), selectedList: null });
    mocks.getMoviePrimaryHref.mockResolvedValue('/mam/movie/8');

    const data = await load(8, 'list', '4');

    expect(data?.fullPageHref).toBe('/mam/movie/8');
  });

  it('on a list page, a movie of that list keeps the list context', async () => {
    mocks.getList.mockResolvedValue({ ...detail(8), selectedList: { id: 4 } });

    const data = await load(8, 'list', '4');

    expect(data?.fullPageHref).toBeUndefined();
    expect(mocks.getMoviePrimaryHref).not.toHaveBeenCalled();
  });
});
