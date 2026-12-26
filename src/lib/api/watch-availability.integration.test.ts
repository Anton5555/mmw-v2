import { beforeEach, describe, expect, it } from 'vitest';
import type { WatchOfferKind } from '@generated/prisma/client';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createUser } from '../../../tests/integration/factories';
import { getMamMovies } from './mam';
import { getSeenOrRatedMovieIds } from './movie-seen';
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

const base = {
  country: 'AR',
  providerIds: [] as number[],
  scope: 'pais' as 'pais' | 'servicios',
  mamPage: 1,
  listsPage: 1,
  ltaPage: 1,
};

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
      ltaPage: 1,
    });

    expect(ids(result.mam.movies)).toEqual([streaming.id]);
  });

  it('with services picked, only those providers count, including free and ads', async () => {
    const onMine = await mamMovie({ mamRank: 1 });
    const onOther = await mamMovie({ mamRank: 2 });
    const freeElsewhere = await mamMovie({ mamRank: 3 });
    const adsElsewhere = await mamMovie({ mamRank: 4 });
    const freeOnMine = await mamMovie({ mamRank: 5 });
    const adsOnMine = await mamMovie({ mamRank: 6 });
    const otherCountry = await mamMovie({ mamRank: 7 });
    await offer(onMine.id, NETFLIX, 'FLATRATE');
    await offer(onOther.id, MUBI, 'FLATRATE');
    await offer(freeElsewhere.id, MUBI, 'FREE');
    await offer(adsElsewhere.id, APPLE, 'ADS');
    await offer(freeOnMine.id, NETFLIX, 'FREE');
    await offer(adsOnMine.id, NETFLIX, 'ADS');
    await offer(otherCountry.id, NETFLIX, 'FLATRATE', 'UY');

    const result = await getQueVeoMovies({
      ...base,
      providerIds: [NETFLIX],
      scope: 'servicios',
    });

    expect(ids(result.mam.movies)).toEqual(
      [onMine.id, freeOnMine.id, adsOnMine.id].toSorted((a, b) => a - b)
    );
    expect(result.mam.total).toBe(3);
    // Cards show the services that qualify the movie, not every offer.
    const mine = result.mam.movies.find((m) => m.id === onMine.id);
    expect(mine?.providers).toEqual([{ id: NETFLIX, name: 'Netflix', logoPath: '/n.jpg' }]);
  });

  it('with no services picked, any subscription, free or ads offer in the country counts', async () => {
    const flat = await mamMovie({ mamRank: 1 });
    const free = await mamMovie({ mamRank: 2 });
    const ads = await mamMovie({ mamRank: 3 });
    const rent = await mamMovie({ mamRank: 4 });
    await offer(flat.id, MUBI, 'FLATRATE');
    await offer(free.id, APPLE, 'FREE');
    await offer(ads.id, APPLE, 'ADS');
    await offer(rent.id, APPLE, 'RENT');

    const result = await getQueVeoMovies({ ...base, providerIds: [], scope: 'servicios' });

    expect(ids(result.mam.movies)).toEqual(
      [flat.id, free.id, ads.id].toSorted((a, b) => a - b)
    );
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
      ltaPage: 1,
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
      ltaPage: 1,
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
      ltaPage: 1,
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
      ltaPage: 1,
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

    expect(ids(result.movies)).toEqual([onMine.id]);
    expect(result.pagination.totalCount).toBe(1);
  });

  it('without a watch filter every MAM movie is returned', async () => {
    await mamMovie({ mamRank: 1 });
    await mamMovie({ mamRank: 2 });

    const result = await getMamMovies(baseQuery);

    expect(result.pagination.totalCount).toBe(2);
  });

  it('an IMDb id typed as title finds the film and still combines with the imdb filter', async () => {
    const wanted = await mamMovie({ mamRank: 1 });
    const other = await mamMovie({ mamRank: 2 });

    const byTitle = await getMamMovies({ ...baseQuery, title: wanted.imdbId });
    const both = await getMamMovies({ ...baseQuery, title: wanted.imdbId, imdb: other.imdbId });

    expect(ids(byTitle.movies)).toEqual([wanted.id]);
    expect(both.movies).toEqual([]);
  });
});

async function closedBatch(number: number, movieIds: number[]) {
  return prisma.imdbLtaBatch.create({
    data: {
      number,
      status: 'CLOSED',
      closedAt: new Date(),
      movies: { create: movieIds.map((movieId, i) => ({ movieId, position: i + 1 })) },
    },
  });
}

async function openBatch(number: number, movieIds: number[]) {
  return prisma.imdbLtaBatch.create({
    data: {
      number,
      status: 'OPEN',
      movies: { create: movieIds.map((movieId, i) => ({ movieId, position: i + 1 })) },
    },
  });
}

async function streamable(overrides: Parameters<typeof createMovie>[0] = {}) {
  const movie = await createMovie(overrides);
  await offer(movie.id, NETFLIX, 'FLATRATE');
  return movie;
}

describe('¿Qué veo hoy? IMDB LTA section', () => {
  it('only released IMDB LTA movies appear: open-lote and locked candidates do not', async () => {
    const released = await streamable();
    const inOpen = await streamable();
    // Locked: never placed in a batch (the query ignores nominations).
    await streamable();
    const closedAndOpen = await streamable();
    await closedBatch(1, [released.id, closedAndOpen.id]);
    await openBatch(2, [inOpen.id, closedAndOpen.id]);

    const result = await getQueVeoMovies(base);

    expect(ids(result.lta.movies)).toEqual([released.id]);
    expect(result.lta.total).toBe(1);
  });

  it('orders by the most recently closed batch first, then position, and applies availability', async () => {
    const older = await streamable();
    const newerSecond = await streamable();
    const newerFirst = await streamable();
    const notAvailable = await createMovie();
    await closedBatch(1, [older.id]);
    await closedBatch(2, [newerFirst.id, notAvailable.id, newerSecond.id]);

    const result = await getQueVeoMovies(base);

    expect(result.lta.movies.map((m) => m.id)).toEqual([
      newerFirst.id,
      newerSecond.id,
      older.id,
    ]);
    expect(result.lta.total).toBe(3);
  });

  it('a movie shown in the MAM or lists section is not repeated in IMDB LTA', async () => {
    const mam = await streamable({ mamTotalPicks: 2, mamRank: 1 });
    const inList = await streamable();
    const ltaOnly = await streamable();
    await publishedList([inList.id]);
    await closedBatch(1, [mam.id, inList.id, ltaOnly.id]);

    const result = await getQueVeoMovies(base);

    expect(ids(result.lta.movies)).toEqual([ltaOnly.id]);
  });

  it('the IMDB LTA section returns no scores or rating counts', async () => {
    const user = await createUser();
    const movie = await streamable();
    await closedBatch(1, [movie.id]);
    await prisma.imdbLtaRating.create({
      data: { userId: user.id, movieId: movie.id, score: 9 },
    });

    const result = await getQueVeoMovies(base);

    expect(Object.keys(result.lta).toSorted()).toEqual(['movies', 'total']);
    expect(Object.keys(result.lta.movies[0]!).toSorted()).toEqual([
      'id',
      'originalLanguage',
      'originalTitle',
      'posterUrl',
      'providers',
      'releaseYear',
      'title',
    ]);
    expect(JSON.stringify(result.lta)).not.toMatch(/score|rating|rank/i);
  });

  it('pages cumulatively', async () => {
    const movies = [];
    for (let i = 0; i < 26; i++) movies.push(await streamable());
    await closedBatch(1, movies.map((m) => m.id));

    const first = await getQueVeoMovies(base);
    const second = await getQueVeoMovies({ ...base, ltaPage: 2 });

    expect(first.lta.movies).toHaveLength(24);
    expect(second.lta.movies).toHaveLength(26);
    expect(second.lta.total).toBe(26);
  });
});

describe('¿Qué veo hoy? hides seen movies', () => {
  it('movies marked La vi or rated in IMDB LTA are hidden by default; skipped (No vista) movies still show', async () => {
    const user = await createUser();
    const seenMam = await streamable({ mamTotalPicks: 2, mamRank: 1 });
    const seenList = await streamable();
    const ratedLta = await streamable();
    const skippedLta = await streamable();
    const unseen = await streamable({ mamTotalPicks: 2, mamRank: 2 });
    await publishedList([seenList.id]);
    await closedBatch(1, [ratedLta.id, skippedLta.id]);
    await prisma.movieSeen.createMany({
      data: [
        { userId: user.id, movieId: seenMam.id },
        { userId: user.id, movieId: seenList.id },
      ],
    });
    await prisma.imdbLtaRating.create({
      data: { userId: user.id, movieId: ratedLta.id, score: 7 },
    });
    await prisma.imdbLtaSkip.create({ data: { userId: user.id, movieId: skippedLta.id } });

    const hidden = await getSeenOrRatedMovieIds(user.id);
    const result = await getQueVeoMovies({ ...base, excludeMovieIds: hidden });

    expect(ids(result.mam.movies)).toEqual([unseen.id]);
    expect(result.mam.total).toBe(1);
    expect(result.lists.movies).toEqual([]);
    expect(result.lists.total).toBe(0);
    expect(ids(result.lta.movies)).toEqual([skippedLta.id]);
    expect(result.lta.total).toBe(1);
  });

  it('mostrarVistas shows seen movies again', async () => {
    const user = await createUser();
    const seen = await streamable({ mamTotalPicks: 2, mamRank: 1 });
    const rated = await streamable();
    await closedBatch(1, [rated.id]);
    await prisma.movieSeen.create({ data: { userId: user.id, movieId: seen.id } });
    await prisma.imdbLtaRating.create({
      data: { userId: user.id, movieId: rated.id, score: 7 },
    });

    // With mostrarVistas the page passes no ids to exclude.
    const result = await getQueVeoMovies({ ...base, excludeMovieIds: [] });

    expect(ids(result.mam.movies)).toEqual([seen.id]);
    expect(ids(result.lta.movies)).toEqual([rated.id]);
  });
});

describe('getSeenOrRatedMovieIds', () => {
  it('returns only the given user ids: seen plus rated, once each', async () => {
    const [me, other] = [await createUser(), await createUser()];
    const [seen, rated, both, theirs] = [
      await createMovie(),
      await createMovie(),
      await createMovie(),
      await createMovie(),
    ];
    await prisma.movieSeen.createMany({
      data: [
        { userId: me.id, movieId: seen.id },
        { userId: me.id, movieId: both.id },
        { userId: other.id, movieId: theirs.id },
      ],
    });
    await prisma.imdbLtaRating.createMany({
      data: [
        { userId: me.id, movieId: rated.id, score: 5 },
        { userId: me.id, movieId: both.id, score: 6 },
        { userId: other.id, movieId: theirs.id, score: 8 },
      ],
    });

    expect((await getSeenOrRatedMovieIds(me.id)).toSorted((a, b) => a - b)).toEqual(
      [seen.id, rated.id, both.id].toSorted((a, b) => a - b)
    );
    expect(await getSeenOrRatedMovieIds('nobody')).toEqual([]);
  });
});
