import { beforeEach, describe, expect, it } from 'vitest';
import type { WatchOfferKind } from '@generated/prisma/client';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie } from '../../../tests/integration/factories';
import { getMamMovies } from './mam';
import { getQueVeoMovies } from './watch-availability';

const NETFLIX = 8;
const MUBI = 11;
const APPLE = 2;

beforeEach(async () => {
  await resetDatabase();
  await prisma.watchProvider.createMany({
    data: [
      { id: NETFLIX, name: 'Netflix', logoPath: '/n.jpg' },
      { id: MUBI, name: 'MUBI', logoPath: '/m.jpg' },
      { id: APPLE, name: 'Apple TV', logoPath: null },
    ],
  });
});

async function offer(movieId: number, providerId: number, kind: WatchOfferKind, country = 'AR') {
  await prisma.movieWatchOffer.create({ data: { movieId, providerId, kind, country } });
}

const mamMovie = (overrides: Parameters<typeof createMovie>[0] = {}) =>
  createMovie({ mamTotalPicks: 2, mamRank: 1, ...overrides });

async function publishedList(movieIds: number[], status: 'PUBLISHED' | 'OPEN' = 'PUBLISHED') {
  return prisma.list.create({
    data: {
      name: 'Lista',
      description: '',
      letterboxdUrl: 'https://letterboxd.com/l',
      imgUrl: '',
      createdBy: 'test',
      tags: '',
      status,
      movies: { create: movieIds.map((movieId) => ({ movieId })) },
    },
  });
}

const ids = (movies: { id: number }[]) => movies.map((m) => m.id).toSorted((a, b) => a - b);

describe('¿Qué veo hoy? availability', () => {
  it('rent never counts as available', async () => {
    const rentOnly = await mamMovie({ mamRank: 1 });
    const streaming = await mamMovie({ mamRank: 2 });
    await offer(rentOnly.id, APPLE, 'RENT');
    await offer(streaming.id, NETFLIX, 'FLATRATE');

    const result = await getQueVeoMovies({
      country: 'AR',
      providerIds: [],
      scope: 'pais',
      mamPage: 1,
      listsPage: 1,
    });

    expect(ids(result.mam.movies)).toEqual([streaming.id]);
  });

  it('with services picked, flatrate counts only on those services; free and ads count on any provider', async () => {
    const onMine = await mamMovie({ mamRank: 1 });
    const onOther = await mamMovie({ mamRank: 2 });
    const freeElsewhere = await mamMovie({ mamRank: 3 });
    const adsElsewhere = await mamMovie({ mamRank: 4 });
    const otherCountry = await mamMovie({ mamRank: 5 });
    await offer(onMine.id, NETFLIX, 'FLATRATE');
    await offer(onOther.id, MUBI, 'FLATRATE');
    await offer(freeElsewhere.id, MUBI, 'FREE');
    await offer(adsElsewhere.id, APPLE, 'ADS');
    await offer(otherCountry.id, NETFLIX, 'FLATRATE', 'UY');

    const result = await getQueVeoMovies({
      country: 'AR',
      providerIds: [NETFLIX],
      scope: 'servicios',
      mamPage: 1,
      listsPage: 1,
    });

    expect(ids(result.mam.movies)).toEqual(
      [onMine.id, freeElsewhere.id, adsElsewhere.id].toSorted((a, b) => a - b)
    );
    expect(result.mam.total).toBe(3);
    // Cards show the services that qualify the movie, not every offer.
    const mine = result.mam.movies.find((m) => m.id === onMine.id);
    expect(mine?.providers).toEqual([{ id: NETFLIX, name: 'Netflix', logoPath: '/n.jpg' }]);
  });

  it('with the pais scope, any subscription offer in the country counts', async () => {
    const onMubi = await mamMovie({ mamRank: 1 });
    await offer(onMubi.id, MUBI, 'FLATRATE');

    const result = await getQueVeoMovies({
      country: 'AR',
      providerIds: [NETFLIX],
      scope: 'pais',
      mamPage: 1,
      listsPage: 1,
    });

    expect(ids(result.mam.movies)).toEqual([onMubi.id]);
  });

  it('only PUBLISHED lists feed ¿Qué veo hoy?', async () => {
    const inPublished = await createMovie();
    const inOpen = await createMovie();
    await offer(inPublished.id, NETFLIX, 'FLATRATE');
    await offer(inOpen.id, NETFLIX, 'FLATRATE');
    await publishedList([inPublished.id]);
    await publishedList([inOpen.id], 'OPEN');

    const result = await getQueVeoMovies({
      country: 'AR',
      providerIds: [],
      scope: 'pais',
      mamPage: 1,
      listsPage: 1,
    });

    expect(ids(result.lists.movies)).toEqual([inPublished.id]);
  });

  it('a MAM movie that is also in a list shows once, in the MAM section', async () => {
    const both = await mamMovie();
    const listOnly = await createMovie();
    await offer(both.id, NETFLIX, 'FLATRATE');
    await offer(listOnly.id, NETFLIX, 'FLATRATE');
    await publishedList([both.id, listOnly.id]);

    const result = await getQueVeoMovies({
      country: 'AR',
      providerIds: [],
      scope: 'pais',
      mamPage: 1,
      listsPage: 1,
    });

    expect(ids(result.mam.movies)).toEqual([both.id]);
    expect(ids(result.lists.movies)).toEqual([listOnly.id]);
  });

  it('lists newest list first and pages cumulatively', async () => {
    const older = await createMovie();
    const newer = await createMovie();
    await offer(older.id, NETFLIX, 'FLATRATE');
    await offer(newer.id, NETFLIX, 'FLATRATE');
    const oldList = await publishedList([older.id]);
    await prisma.list.update({
      where: { id: oldList.id },
      data: { createdAt: new Date('2020-01-01') },
    });
    await publishedList([newer.id]);

    const result = await getQueVeoMovies({
      country: 'AR',
      providerIds: [],
      scope: 'pais',
      mamPage: 1,
      listsPage: 1,
    });

    expect(result.lists.movies.map((m) => m.id)).toEqual([newer.id, older.id]);
    expect(result.lists.total).toBe(2);
  });
});

describe('getMamMovies with a watch filter', () => {
  const baseQuery = { page: 1, limit: 20 };

  it('with disponible=servicios and prefs, returns only qualifying movies', async () => {
    const onMine = await mamMovie({ mamRank: 1 });
    const onOther = await mamMovie({ mamRank: 2 });
    const free = await mamMovie({ mamRank: 3 });
    const rentOnly = await mamMovie({ mamRank: 4 });
    await offer(onMine.id, NETFLIX, 'FLATRATE');
    await offer(onOther.id, MUBI, 'FLATRATE');
    await offer(free.id, APPLE, 'FREE');
    await offer(rentOnly.id, NETFLIX, 'RENT');

    const result = await getMamMovies({
      ...baseQuery,
      watch: { country: 'AR', providerIds: [NETFLIX], scope: 'servicios' },
    });

    expect(ids(result.movies)).toEqual([onMine.id, free.id].toSorted((a, b) => a - b));
    expect(result.pagination.totalCount).toBe(2);
  });

  it('without a watch filter every MAM movie is returned', async () => {
    await mamMovie({ mamRank: 1 });
    await mamMovie({ mamRank: 2 });

    const result = await getMamMovies(baseQuery);

    expect(result.pagination.totalCount).toBe(2);
  });
});
