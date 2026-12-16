import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getRegionWatchProviders: vi.fn(),
  user: { findUnique: vi.fn() },
  movieWatchOffer: { groupBy: vi.fn() },
  watchProvider: { findMany: vi.fn() },
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    user: mocks.user,
    movieWatchOffer: mocks.movieWatchOffer,
    watchProvider: mocks.watchProvider,
  },
}));
vi.mock('@/lib/tmdb', () => ({
  getRegionWatchProviders: mocks.getRegionWatchProviders,
}));

import {
  availabilityWhere,
  getStreamingProviderOptions,
  getUserWatchPrefs,
  orderProviderOptions,
} from './watch-availability';

type OfferFilter = {
  country: string;
  kind?: { in: string[] } | string;
  providerId?: { in: number[] };
  OR?: OfferFilter[];
};

const offerFilter = (where: ReturnType<typeof availabilityWhere>) =>
  (where.watchOffers as { some: OfferFilter }).some;

describe('availabilityWhere', () => {
  it('rent never counts as available', () => {
    for (const scope of ['pais', 'servicios'] as const) {
      for (const providerIds of [[], [8, 337]]) {
        const where = availabilityWhere({ country: 'AR', providerIds, scope });
        expect(JSON.stringify(where)).not.toContain('RENT');
      }
    }
  });

  it('with no services picked, any subscription, free or ads offer in the member country counts', () => {
    for (const scope of ['pais', 'servicios'] as const) {
      const where = availabilityWhere({ country: 'UY', providerIds: [], scope });
      expect(offerFilter(where)).toEqual({
        country: 'UY',
        kind: { in: ['FLATRATE', 'FREE', 'ADS'] },
      });
    }
  });

  it('the pais scope ignores picked services', () => {
    const where = availabilityWhere({ country: 'AR', providerIds: [8], scope: 'pais' });
    expect(offerFilter(where)).toEqual({
      country: 'AR',
      kind: { in: ['FLATRATE', 'FREE', 'ADS'] },
    });
  });

  it('with services picked, flatrate counts only on those services; free and ads count on any provider', () => {
    const where = availabilityWhere({
      country: 'AR',
      providerIds: [8, 337],
      scope: 'servicios',
    });
    expect(offerFilter(where)).toEqual({
      country: 'AR',
      OR: [
        { kind: 'FLATRATE', providerId: { in: [8, 337] } },
        { kind: { in: ['FREE', 'ADS'] } },
      ],
    });
  });
});

describe('getUserWatchPrefs', () => {
  it('a null watchCountry is treated as AR', async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: null, streamingProviderIds: [] });
    expect(await getUserWatchPrefs('u1')).toEqual({ country: 'AR', providerIds: [] });
  });

  it('returns the normalized country and the picked services', async () => {
    mocks.user.findUnique.mockResolvedValue({ watchCountry: ' uy ', streamingProviderIds: [8, 337] });
    expect(await getUserWatchPrefs('u1')).toEqual({ country: 'UY', providerIds: [8, 337] });
  });

  it('falls back to AR with no services when the user row is missing', async () => {
    mocks.user.findUnique.mockResolvedValue(null);
    expect(await getUserWatchPrefs('ghost')).toEqual({ country: 'AR', providerIds: [] });
  });
});

const stored = (id: number, name: string, movieCount: number) => ({
  id,
  name,
  logoPath: `/stored-${id}.jpg`,
  movieCount,
});
const region = (
  id: number,
  name: string,
  priorities: Record<string, number> | undefined,
  display_priority = 50
) => ({
  provider_id: id,
  provider_name: name,
  logo_path: `/tmdb-${id}.jpg`,
  display_priority,
  display_priorities: priorities,
});

describe('orderProviderOptions', () => {
  it('puts providers with club movies first by count, then TMDB-only ones by country priority', () => {
    const options = orderProviderOptions(
      [stored(8, 'Netflix', 10), stored(337, 'Disney Plus', 30), stored(11, 'MUBI', 10)],
      [
        region(1, 'Zeta', { AR: 2 }),
        region(2, 'Alfa', { AR: 9 }),
        region(3, 'Beta', { AR: 2 }),
        region(8, 'Netflix', { AR: 1 }),
      ],
      'AR'
    );
    expect(options.map((o) => o.id)).toEqual([337, 11, 8, 3, 1, 2]);
  });

  it('lists a provider found in both sources once, keeping the stored name and logo', () => {
    const options = orderProviderOptions(
      [stored(8, 'Netflix (stored)', 4)],
      [region(8, 'Netflix (tmdb)', { AR: 1 })],
      'AR'
    );
    expect(options).toEqual([
      { id: 8, name: 'Netflix (stored)', logoPath: '/stored-8.jpg', movieCount: 4 },
    ]);
  });

  it('gives TMDB-only providers movieCount 0 and falls back to display_priority', () => {
    const options = orderProviderOptions(
      [],
      [region(5, 'Late', undefined, 40), region(6, 'Early', undefined, 3)],
      'UY'
    );
    expect(options).toEqual([
      { id: 6, name: 'Early', logoPath: '/tmdb-6.jpg', movieCount: 0 },
      { id: 5, name: 'Late', logoPath: '/tmdb-5.jpg', movieCount: 0 },
    ]);
  });
});

describe('getStreamingProviderOptions', () => {
  beforeEach(() => {
    mocks.movieWatchOffer.groupBy.mockResolvedValue([]);
    mocks.watchProvider.findMany.mockResolvedValue([]);
  });

  it('a country with no stored offers still lists TMDB services', async () => {
    mocks.getRegionWatchProviders.mockResolvedValue([region(8, 'Netflix', { UY: 1 })]);

    const result = await getStreamingProviderOptions('UY');

    expect(mocks.getRegionWatchProviders).toHaveBeenCalledWith('UY');
    expect(result.tmdbAvailable).toBe(true);
    expect(result.options).toEqual([
      { id: 8, name: 'Netflix', logoPath: '/tmdb-8.jpg', movieCount: 0 },
    ]);
  });

  it('counts only subscription offers in that country', async () => {
    mocks.movieWatchOffer.groupBy.mockResolvedValue([{ providerId: 8, _count: { _all: 3 } }]);
    mocks.watchProvider.findMany.mockResolvedValue([{ id: 8, name: 'Netflix', logoPath: '/n.jpg' }]);
    mocks.getRegionWatchProviders.mockResolvedValue([]);

    const result = await getStreamingProviderOptions('AR');

    expect(mocks.movieWatchOffer.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { country: 'AR', kind: 'FLATRATE' } })
    );
    expect(result.options).toEqual([
      { id: 8, name: 'Netflix', logoPath: '/n.jpg', movieCount: 3 },
    ]);
  });

  it('returns the stored-only list when TMDB fails, and says so', async () => {
    mocks.movieWatchOffer.groupBy.mockResolvedValue([{ providerId: 8, _count: { _all: 3 } }]);
    mocks.watchProvider.findMany.mockResolvedValue([{ id: 8, name: 'Netflix', logoPath: null }]);
    mocks.getRegionWatchProviders.mockResolvedValue(null);

    const result = await getStreamingProviderOptions('AR');

    expect(result.tmdbAvailable).toBe(false);
    expect(result.options.map((o) => o.id)).toEqual([8]);
  });
});
