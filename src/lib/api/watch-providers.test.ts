import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  getMovieWatchProviders: vi.fn(),
  user: { findMany: vi.fn(), findUnique: vi.fn() },
  movie: { findMany: vi.fn(), update: vi.fn() },
  movieWatchProviders: {
    deleteMany: vi.fn(),
    upsert: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  watchProvider: { upsert: vi.fn() },
  movieWatchOffer: { deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    user: mocks.user,
    movie: mocks.movie,
    movieWatchProviders: mocks.movieWatchProviders,
    watchProvider: mocks.watchProvider,
    movieWatchOffer: mocks.movieWatchOffer,
    $transaction: mocks.$transaction,
  },
}));
vi.mock('@/lib/get-session', () => ({ getCurrentSession: mocks.getCurrentSession }));
vi.mock('@/lib/tmdb', () => ({ getMovieWatchProviders: mocks.getMovieWatchProviders }));

import {
  getTrackedWatchCountries,
  getWatchBadgesForCurrentUser,
  getWatchProvidersForCurrentUser,
  syncWatchProvidersBatch,
  toStoredProviders,
} from './watch-providers';

const netflix = { provider_id: 8, provider_name: 'Netflix', logo_path: '/n.jpg', display_priority: 2 };
const mubi = { provider_id: 11, provider_name: 'MUBI', logo_path: '/m.jpg', display_priority: 1 };
const apple = { provider_id: 2, provider_name: 'Apple TV', logo_path: null, display_priority: 5 };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.user.findMany.mockResolvedValue([]);
  mocks.movie.findMany.mockResolvedValue([]);
  mocks.$transaction.mockResolvedValue([]);
  mocks.movieWatchProviders.deleteMany.mockImplementation((args) => ({ op: 'deleteMany', args }));
  mocks.movieWatchProviders.upsert.mockImplementation((args) => ({ op: 'upsert', args }));
  mocks.watchProvider.upsert.mockResolvedValue({});
  mocks.movieWatchOffer.deleteMany.mockImplementation((args) => ({ op: 'offersDelete', args }));
  mocks.movieWatchOffer.createMany.mockImplementation((args) => ({ op: 'offersCreate', args }));
  mocks.movie.update.mockImplementation((args) => ({ op: 'movieUpdate', args }));
});

describe('toStoredProviders', () => {
  it('sorts by TMDB display priority, keeps only id, name and logo, and drops buy', () => {
    expect(
      toStoredProviders({ flatrate: [netflix, mubi], rent: [apple], buy: [apple] })
    ).toEqual({
      flatrate: [
        { id: 11, name: 'MUBI', logoPath: '/m.jpg' },
        { id: 8, name: 'Netflix', logoPath: '/n.jpg' },
      ],
      free: [],
      ads: [],
      rent: [{ id: 2, name: 'Apple TV', logoPath: null }],
    });
  });
});

describe('getTrackedWatchCountries', () => {
  it('always includes AR and normalizes member countries, ignoring junk', async () => {
    mocks.user.findMany.mockResolvedValue([
      { watchCountry: 'es' },
      { watchCountry: ' US ' },
      { watchCountry: 'Argentina' },
    ]);
    expect(await getTrackedWatchCountries()).toEqual(['AR', 'ES', 'US']);
  });
});

describe('syncWatchProvidersBatch', () => {
  it('asks for the stalest movies first, never-synced before the rest', async () => {
    await syncWatchProvidersBatch(25);
    expect(mocks.movie.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tmdbId: { not: null } },
        take: 25,
        orderBy: [
          { watchProvidersSyncedAt: { sort: 'asc', nulls: 'first' } },
          { id: 'asc' },
        ],
      })
    );
  });

  it('stores tracked countries only, drops stale countries and stamps the movie', async () => {
    mocks.user.findMany.mockResolvedValue([{ watchCountry: 'ES' }]);
    mocks.movie.findMany.mockResolvedValue([{ id: 1, tmdbId: 949 }]);
    mocks.getMovieWatchProviders.mockResolvedValue({
      AR: { link: 'https://tmdb/ar', flatrate: [netflix] },
      ES: { link: 'https://tmdb/es' }, // no providers: not stored
      FR: { flatrate: [mubi] }, // not tracked
    });

    const result = await syncWatchProvidersBatch();

    expect(result).toEqual({ countries: ['AR', 'ES'], processed: 1, updated: 1, failed: 0 });
    const ops = mocks.$transaction.mock.calls[0][0];
    expect(ops.map((op: { op: string }) => op.op)).toEqual([
      'offersDelete',
      'offersCreate',
      'deleteMany',
      'upsert',
      'movieUpdate',
    ]);
    expect(ops[2].args.where).toEqual({ movieId: 1, country: { notIn: ['AR'] } });
    expect(ops[3].args.create).toMatchObject({ movieId: 1, country: 'AR', link: 'https://tmdb/ar' });
    expect(JSON.parse(ops[3].args.create.providers).flatrate).toEqual([
      { id: 8, name: 'Netflix', logoPath: '/n.jpg' },
    ]);
    expect(ops[4].args).toMatchObject({ where: { id: 1 }, data: { watchProvidersSyncedAt: expect.any(Date) } });
  });

  it('writes offers and the catalogue matching the JSON, ignoring buy', async () => {
    mocks.movie.findMany.mockResolvedValue([{ id: 1, tmdbId: 949 }]);
    mocks.getMovieWatchProviders.mockResolvedValue({
      AR: { flatrate: [netflix, mubi], ads: [netflix], rent: [apple], buy: [mubi] },
    });

    await syncWatchProvidersBatch();

    const ops = mocks.$transaction.mock.calls[0][0];
    // Catalogue rows are upserted once, in id order, outside the movie transaction.
    expect(ops.some((op: { op: string }) => op.op === 'providerUpsert')).toBe(false);
    const catalogue = mocks.watchProvider.upsert.mock.calls.map(
      (call: { create: unknown }[]) => call[0].create
    );
    expect(catalogue).toEqual([
      { id: 2, name: 'Apple TV', logoPath: null },
      { id: 8, name: 'Netflix', logoPath: '/n.jpg' },
      { id: 11, name: 'MUBI', logoPath: '/m.jpg' },
    ]);
    const create = ops.find((op: { op: string }) => op.op === 'offersCreate');
    expect(create.args.data).toEqual([
      { movieId: 1, country: 'AR', providerId: 11, kind: 'FLATRATE' },
      { movieId: 1, country: 'AR', providerId: 8, kind: 'FLATRATE' },
      { movieId: 1, country: 'AR', providerId: 8, kind: 'ADS' },
      { movieId: 1, country: 'AR', providerId: 2, kind: 'RENT' },
    ]);
  });

  it('a movie that lost every option deletes its offers', async () => {
    mocks.movie.findMany.mockResolvedValue([{ id: 1, tmdbId: 949 }]);
    mocks.getMovieWatchProviders.mockResolvedValue({});

    await syncWatchProvidersBatch();

    const ops = mocks.$transaction.mock.calls[0][0];
    expect(ops.find((op: { op: string }) => op.op === 'offersDelete').args).toEqual({
      where: { movieId: 1 },
    });
    expect(ops.find((op: { op: string }) => op.op === 'offersCreate').args.data).toEqual([]);
  });

  it('a failed TMDB call writes nothing, offers included', async () => {
    mocks.movie.findMany.mockResolvedValue([{ id: 1, tmdbId: 10 }]);
    mocks.getMovieWatchProviders.mockResolvedValue(null);

    await syncWatchProvidersBatch();

    expect(mocks.$transaction).not.toHaveBeenCalled();
    expect(mocks.movieWatchOffer.deleteMany).not.toHaveBeenCalled();
  });

  it('upserts the shared catalogue once per chunk, sorted by id, before any movie transaction', async () => {
    mocks.movie.findMany.mockResolvedValue([
      { id: 1, tmdbId: 10 },
      { id: 2, tmdbId: 20 },
    ]);
    mocks.getMovieWatchProviders.mockImplementation(async (id: number) => ({
      AR: id === 10 ? { flatrate: [netflix, apple] } : { flatrate: [apple, mubi] },
    }));
    const order: string[] = [];
    mocks.watchProvider.upsert.mockImplementation(async (args) => {
      order.push(`provider:${args.where.id}`);
      return {};
    });
    mocks.$transaction.mockImplementation(async () => {
      order.push('tx');
      return [];
    });

    await syncWatchProvidersBatch();

    expect(order).toEqual(['provider:2', 'provider:8', 'provider:11', 'tx', 'tx']);
  });

  it('leaves a movie unstamped when TMDB fails, so the next call retries it', async () => {
    mocks.movie.findMany.mockResolvedValue([
      { id: 1, tmdbId: 10 },
      { id: 2, tmdbId: 20 },
    ]);
    mocks.getMovieWatchProviders.mockImplementation(async (id: number) =>
      id === 10 ? null : {}
    );

    const result = await syncWatchProvidersBatch();

    expect(result).toMatchObject({ processed: 2, updated: 1, failed: 1 });
    expect(mocks.$transaction).toHaveBeenCalledOnce();
    expect(mocks.movie.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 2 } }));
  });

  it('counts a failed database write as a failure without stopping the batch', async () => {
    mocks.movie.findMany.mockResolvedValue([
      { id: 1, tmdbId: 10 },
      { id: 2, tmdbId: 20 },
    ]);
    mocks.getMovieWatchProviders.mockResolvedValue({});
    mocks.$transaction.mockRejectedValueOnce(new Error('db down')).mockResolvedValue([]);

    expect(await syncWatchProvidersBatch()).toMatchObject({ updated: 1, failed: 1 });
  });
});

describe('getWatchProvidersForCurrentUser', () => {
  const stored = JSON.stringify({ flatrate: [{ id: 8, name: 'Netflix', logoPath: '/n.jpg' }] });

  beforeEach(() => {
    mocks.getCurrentSession.mockResolvedValue({ user: { id: 'u1' } });
  });

  it('returns nothing without a session', async () => {
    mocks.getCurrentSession.mockResolvedValue(null);
    expect(await getWatchProvidersForCurrentUser(1)).toBeNull();
    expect(mocks.movieWatchProviders.findUnique).not.toHaveBeenCalled();
  });

  it("uses the member's country", async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: 'es' });
    mocks.movieWatchProviders.findUnique.mockResolvedValue({ link: 'L', providers: stored });

    const view = await getWatchProvidersForCurrentUser(1);

    expect(mocks.movieWatchProviders.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { movieId_country: { movieId: 1, country: 'ES' } } })
    );
    expect(view).toEqual({
      country: 'ES',
      link: 'L',
      providers: {
        flatrate: [{ id: 8, name: 'Netflix', logoPath: '/n.jpg' }],
        free: [],
        ads: [],
        rent: [],
      },
      myProviderIds: [],
    });
  });

  it("returns the member's own service ids from the same user read", async () => {
    mocks.user.findUnique.mockResolvedValue({
      watchCountry: 'AR',
      streamingProviderIds: [8, 11],
    });
    mocks.movieWatchProviders.findUnique.mockResolvedValue({ link: null, providers: stored });

    const view = await getWatchProvidersForCurrentUser(1);

    expect(view?.myProviderIds).toEqual([8, 11]);
    expect(mocks.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('falls back to AR when the member has no country', async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: null, streamingProviderIds: [] });
    mocks.movieWatchProviders.findUnique.mockResolvedValue(null);

    expect(await getWatchProvidersForCurrentUser(1)).toBeNull();
    expect(mocks.movieWatchProviders.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { movieId_country: { movieId: 1, country: 'AR' } } })
    );
  });

  it('hides a row that only had buy options (stored before buy was dropped)', async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: 'AR' });
    mocks.movieWatchProviders.findUnique.mockResolvedValue({
      link: null,
      providers: JSON.stringify({ buy: [{ id: 2, name: 'Apple TV', logoPath: null }] }),
    });
    expect(await getWatchProvidersForCurrentUser(1)).toBeNull();
  });

  it('ignores a corrupt row instead of throwing', async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: 'AR' });
    mocks.movieWatchProviders.findUnique.mockResolvedValue({ link: null, providers: '{not json' });
    expect(await getWatchProvidersForCurrentUser(1)).toBeNull();
  });
});

describe('getWatchBadgesForCurrentUser', () => {
  const p = (id: number, name: string) => ({ id, name, logoPath: `/${id}.jpg` });

  beforeEach(() => {
    mocks.getCurrentSession.mockResolvedValue({ user: { id: 'u1' } });
    mocks.movieWatchProviders.findMany.mockReset();
  });

  it('returns nothing without a session or ids, and does not query', async () => {
    expect(await getWatchBadgesForCurrentUser([])).toEqual({});
    mocks.getCurrentSession.mockResolvedValue(null);
    expect(await getWatchBadgesForCurrentUser([1])).toEqual({});
    expect(mocks.movieWatchProviders.findMany).not.toHaveBeenCalled();
  });

  it('loads all movies in one query, falling back to AR', async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: null, streamingProviderIds: [] });
    mocks.movieWatchProviders.findMany.mockResolvedValue([]);

    await getWatchBadgesForCurrentUser([1, 2, 3]);

    expect(mocks.movieWatchProviders.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.movieWatchProviders.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { country: 'AR', movieId: { in: [1, 2, 3] } } })
    );
  });

  it('keeps subscription, free and ads (deduped), flags rent-only, skips missing rows', async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: 'es', streamingProviderIds: [9, 77] });
    mocks.movieWatchProviders.findMany.mockResolvedValue([
      {
        movieId: 1,
        providers: JSON.stringify({
          flatrate: [p(8, 'Netflix')],
          free: [p(9, 'Pluto')],
          ads: [p(8, 'Netflix')],
          rent: [p(2, 'Apple TV')],
        }),
      },
      { movieId: 2, providers: JSON.stringify({ rent: [p(2, 'Apple TV')] }) },
      { movieId: 4, providers: 'not json' },
    ]);

    const badges = await getWatchBadgesForCurrentUser([1, 2, 3, 4]);

    expect(mocks.movieWatchProviders.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { country: 'ES', movieId: { in: [1, 2, 3, 4] } } })
    );
    expect(badges).toEqual({
      1: {
        providers: [
          { ...p(8, 'Netflix'), isMine: false },
          { ...p(9, 'Pluto'), isMine: true },
        ],
        rentOnly: false,
      },
      2: { providers: [], rentOnly: true },
    });
  });
});

describe('getWatchBadgesForCurrentUser isMine', () => {
  const p = (id: number) => ({ id, name: `S${id}`, logoPath: null });

  it('reads the user once and marks only picked services, with none picked marking nothing', async () => {
    mocks.getCurrentSession.mockResolvedValue({ user: { id: 'u1' } });
    mocks.user.findUnique.mockReset();
    mocks.user.findUnique.mockResolvedValue({ watchCountry: 'AR', streamingProviderIds: [8] });
    mocks.movieWatchProviders.findMany.mockResolvedValue([
      { movieId: 1, providers: JSON.stringify({ flatrate: [p(8), p(11)], free: [p(9)] }) },
      { movieId: 2, providers: JSON.stringify({ flatrate: [p(11)] }) },
    ]);

    const badges = await getWatchBadgesForCurrentUser([1, 2]);

    expect(mocks.user.findUnique).toHaveBeenCalledTimes(1);
    expect(badges[1].providers.map((x) => [x.id, x.isMine])).toEqual([
      [8, true],
      [11, false],
      [9, false],
    ]);
    expect(badges[2].providers.every((x) => !x.isMine)).toBe(true);

    mocks.user.findUnique.mockResolvedValue({ watchCountry: 'AR', streamingProviderIds: [] });
    const none = await getWatchBadgesForCurrentUser([1]);
    expect(none[1].providers.every((x) => !x.isMine)).toBe(true);
  });
});
