import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  getMovieSyncData: vi.fn(),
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
  genre: { createMany: vi.fn(), findMany: vi.fn() },
  director: { createMany: vi.fn(), findMany: vi.fn() },
  country: { createMany: vi.fn(), findMany: vi.fn() },
  movieGenre: { createMany: vi.fn() },
  movieDirector: { createMany: vi.fn() },
  movieCountry: { createMany: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    user: mocks.user,
    movie: mocks.movie,
    movieWatchProviders: mocks.movieWatchProviders,
    watchProvider: mocks.watchProvider,
    movieWatchOffer: mocks.movieWatchOffer,
    genre: mocks.genre,
    director: mocks.director,
    country: mocks.country,
    movieGenre: mocks.movieGenre,
    movieDirector: mocks.movieDirector,
    movieCountry: mocks.movieCountry,
    $transaction: mocks.$transaction,
  },
}));
vi.mock('@/lib/get-session', () => ({ getCurrentSession: mocks.getCurrentSession }));
vi.mock('@/lib/tmdb', () => ({ getMovieSyncData: mocks.getMovieSyncData }));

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

/** A movie as the batch reads it: by default it has genres, directors and countries. */
const row = (id: number, tmdbId: number, counts: object = {}) => ({
  id,
  tmdbId,
  _count: { genres: 1, directors: 1, countries: 1, ...counts },
});

/** A successful TMDB answer with these providers and no new movie data. */
const tmdb = (providers: object) => ({
  providers,
  details: { runtime: null, keywords: [], overviewEs: null },
});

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
    mocks.movie.findMany.mockResolvedValue([row(1, 949)]);
    mocks.getMovieSyncData.mockResolvedValue(
      tmdb({
        AR: { link: 'https://tmdb/ar', flatrate: [netflix] },
        ES: { link: 'https://tmdb/es' }, // no providers: not stored
        FR: { flatrate: [mubi] }, // not tracked
      })
    );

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
    mocks.movie.findMany.mockResolvedValue([row(1, 949)]);
    mocks.getMovieSyncData.mockResolvedValue(
      tmdb({ AR: { flatrate: [netflix, mubi], ads: [netflix], rent: [apple], buy: [mubi] } })
    );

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
    mocks.movie.findMany.mockResolvedValue([row(1, 949)]);
    mocks.getMovieSyncData.mockResolvedValue(tmdb({}));

    await syncWatchProvidersBatch();

    const ops = mocks.$transaction.mock.calls[0][0];
    expect(ops.find((op: { op: string }) => op.op === 'offersDelete').args).toEqual({
      where: { movieId: 1 },
    });
    expect(ops.find((op: { op: string }) => op.op === 'offersCreate').args.data).toEqual([]);
  });

  it('a failed TMDB call writes nothing, offers included', async () => {
    mocks.movie.findMany.mockResolvedValue([row(1, 10)]);
    mocks.getMovieSyncData.mockResolvedValue(null);

    await syncWatchProvidersBatch();

    expect(mocks.$transaction).not.toHaveBeenCalled();
    expect(mocks.movieWatchOffer.deleteMany).not.toHaveBeenCalled();
  });

  it('upserts the shared catalogue once per chunk, sorted by id, before any movie transaction', async () => {
    mocks.movie.findMany.mockResolvedValue([
      row(1, 10),
      row(2, 20),
    ]);
    mocks.getMovieSyncData.mockImplementation(async (id: number) =>
      tmdb({ AR: id === 10 ? { flatrate: [netflix, apple] } : { flatrate: [apple, mubi] } })
    );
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
      row(1, 10),
      row(2, 20),
    ]);
    mocks.getMovieSyncData.mockImplementation(async (id: number) =>
      id === 10 ? null : tmdb({})
    );

    const result = await syncWatchProvidersBatch();

    expect(result).toMatchObject({ processed: 2, updated: 1, failed: 1 });
    expect(mocks.$transaction).toHaveBeenCalledOnce();
    expect(mocks.movie.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 2 } }));
  });

  it('counts a failed database write as a failure without stopping the batch', async () => {
    mocks.movie.findMany.mockResolvedValue([
      row(1, 10),
      row(2, 20),
    ]);
    mocks.getMovieSyncData.mockResolvedValue(tmdb({}));
    mocks.$transaction.mockRejectedValueOnce(new Error('db down')).mockResolvedValue([]);

    expect(await syncWatchProvidersBatch()).toMatchObject({ updated: 1, failed: 1 });
  });
});

describe('syncWatchProvidersBatch movie data', () => {
  // The real TMDB reader, with only `fetch` faked.
  beforeEach(async () => {
    const actual = await vi.importActual<typeof import('@/lib/tmdb')>('@/lib/tmdb');
    mocks.getMovieSyncData.mockImplementation(actual.getMovieSyncData);
    mocks.movie.findMany.mockResolvedValue([row(1, 949)]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const respond = (status: number, body: object = {}) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  const translation = (iso_639_1: string, iso_3166_1: string, overview: string) => ({
    iso_639_1,
    iso_3166_1,
    data: { overview },
  });

  const body = (overrides: object = {}) => ({
    runtime: 170,
    keywords: { keywords: [{ id: 1, name: 'Heist' }, { id: 2, name: 'Los Angeles' }] },
    translations: {
      translations: [
        translation('en', 'US', 'A heist.'),
        translation('es', 'ES', 'Un atraco.'),
        translation('es', 'MX', 'Un asalto.'),
      ],
    },
    'watch/providers': { results: { AR: { flatrate: [netflix] } } },
    ...overrides,
  });

  const written = () => mocks.movie.update.mock.calls[0]![0].data;

  it('writes length, keywords and Spanish plot with the offers, in one request', async () => {
    const fetchMock = respond(200, body());

    await syncWatchProvidersBatch();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      'append_to_response=keywords,translations,watch/providers'
    );
    expect(written()).toEqual({
      watchProvidersSyncedAt: expect.any(Date),
      runtime: 170,
      keywords: ['heist', 'los angeles'],
      overviewEs: 'Un asalto.',
    });
    const ops = mocks.$transaction.mock.calls[0]![0];
    expect(ops.find((op: { op: string }) => op.op === 'offersCreate').args.data).toHaveLength(1);
  });

  it('runtime 0 is stored as null', async () => {
    respond(200, body({ runtime: 0 }));
    await syncWatchProvidersBatch();
    expect(written().runtime).toBeNull();
  });

  it('without an es-MX plot it takes another Spanish one that has text', async () => {
    respond(
      200,
      body({
        translations: {
          translations: [
            translation('es', 'MX', '  '),
            translation('en', 'US', 'A heist.'),
            translation('es', 'ES', 'Un atraco.'),
          ],
        },
      })
    );
    await syncWatchProvidersBatch();
    expect(written().overviewEs).toBe('Un atraco.');
  });

  it('with no Spanish plot it stores null', async () => {
    respond(200, body({ translations: { translations: [translation('en', 'US', 'A heist.')] } }));
    await syncWatchProvidersBatch();
    expect(written().overviewEs).toBeNull();
  });

  it('a 404 drops the offers and leaves the three columns alone', async () => {
    respond(404);
    await syncWatchProvidersBatch();
    expect(written()).toEqual({ watchProvidersSyncedAt: expect.any(Date) });
  });

  it('a failed call writes nothing', async () => {
    respond(500);
    const result = await syncWatchProvidersBatch();
    expect(result).toMatchObject({ failed: 1, updated: 0 });
    expect(mocks.$transaction).not.toHaveBeenCalled();
    expect(mocks.movie.update).not.toHaveBeenCalled();
  });
  const nothing = { genres: 0, directors: 0, countries: 0 };
  const filterData = {
    genres: [{ id: 80, name: 'Crime' }],
    production_countries: [{ iso_3166_1: 'US', name: 'United States of America' }],
    credits: { crew: [{ id: 1, job: 'Director', name: 'Michael Mann' }] },
  };
  const links = () => [mocks.movieGenre, mocks.movieDirector, mocks.movieCountry];
  const shared = () => [mocks.genre, mocks.director, mocks.country];

  beforeEach(() => {
    mocks.genre.findMany.mockResolvedValue([{ id: 5, name: 'Crime' }]);
    mocks.director.findMany.mockResolvedValue([{ id: 6, name: 'Michael Mann' }]);
    mocks.country.findMany.mockResolvedValue([{ id: 7, code: 'US' }]);
  });

  it.each([
    [0, true],
    [1, false],
  ])('with %i directors asks for credits: %s, in one request', async (directors, asked) => {
    mocks.movie.findMany.mockResolvedValue([row(1, 949, { directors })]);
    const fetchMock = respond(200, body());

    await syncWatchProvidersBatch();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]![0]).includes('credits')).toBe(asked);
  });

  it.each([404, 500])('a %i writes no genres, directors or countries', async (status) => {
    mocks.movie.findMany.mockResolvedValue([row(1, 949, nothing)]);
    respond(status, filterData);

    await syncWatchProvidersBatch();

    for (const table of [...shared(), ...links()]) {
      expect(table.createMany).not.toHaveBeenCalled();
    }
  });

  it('an answer without genres, countries or credits still syncs the rest', async () => {
    mocks.movie.findMany.mockResolvedValue([row(1, 949, nothing)]);
    respond(200, body());

    expect(await syncWatchProvidersBatch()).toMatchObject({ updated: 1, failed: 0 });

    expect(written().runtime).toBe(170);
    for (const table of links()) expect(table.createMany).not.toHaveBeenCalled();
  });

  it('a failure in the shared rows still syncs providers and details', async () => {
    mocks.movie.findMany.mockResolvedValue([row(1, 949, nothing)]);
    mocks.director.createMany.mockRejectedValueOnce(new Error('db down'));
    respond(200, body(filterData));

    expect(await syncWatchProvidersBatch()).toMatchObject({ updated: 1, failed: 0 });

    expect(written().runtime).toBe(170);
    const ops = mocks.$transaction.mock.calls[0]![0];
    expect(ops.find((op: { op: string }) => op.op === 'offersCreate').args.data).toHaveLength(1);
    for (const table of links()) expect(table.createMany).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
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
