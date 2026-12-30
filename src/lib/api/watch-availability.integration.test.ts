import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WatchOfferKind } from '@generated/prisma/client';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createUser } from '../../../tests/integration/factories';
import { getMamMovies, getUserMamPicks } from './mam';
import { getSeenOrRatedMovieIds } from './movie-seen';
import { NO_MOVIE_FILTERS, type MovieFilters } from '../movie-filters';
import { getQueVeoMovies } from './watch-availability';
import { syncWatchProvidersBatch } from './watch-providers';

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
    await mamMovie({ mamRank: 1, keywords: ['heist'], overviewEs: 'Un asalto.' });
    await mamMovie({ mamRank: 2 });

    const result = await getMamMovies(baseQuery);

    expect(result.pagination.totalCount).toBe(2);
    // The client omits them: they must not travel to the grid.
    expect(result.movies[0]).not.toHaveProperty('keywords');
    expect(result.movies[0]).not.toHaveProperty('overviewEs');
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

describe('¿Qué veo hoy? filters', () => {
  const filters = (some: Partial<MovieFilters> = {}): MovieFilters => ({
    genres: [],
    countries: [],
    decades: [],
    length: null,
    themes: [],
    directors: [],
    yearFrom: null,
    yearTo: null,
    minMinutes: null,
    maxMinutes: null,
    ...some,
  });

  async function withData(
    movieId: number,
    { genres = [] as string[], countries = [] as string[] }
  ) {
    for (const name of genres) {
      const genre = await prisma.genre.upsert({ where: { name }, create: { name }, update: {} });
      await prisma.movieGenre.create({ data: { movieId, genreId: genre.id } });
    }
    for (const code of countries) {
      const country = await prisma.country.upsert({
        where: { code },
        create: { code, name: code },
        update: {},
      });
      await prisma.movieCountry.create({ data: { movieId, countryId: country.id } });
    }
  }

  const mamWith = async (
    data: Parameters<typeof withData>[1],
    overrides: Parameters<typeof createMovie>[0] = {}
  ) => {
    const movie = await streamable({ mamTotalPicks: 2, mamRank: 1, ...overrides });
    await withData(movie.id, data);
    return movie;
  };

  const run = (some: Partial<MovieFilters>) =>
    getQueVeoMovies({ ...base, filters: filters(some) });

  it('several genres: a movie must have all of them', async () => {
    const both = await mamWith({ genres: ['Comedy', 'Romance'] });
    await mamWith({ genres: ['Comedy'] });
    await mamWith({ genres: ['Romance'] });

    const result = await run({ genres: ['Comedy', 'Romance'] });

    expect(ids(result.mam.movies)).toEqual([both.id]);
    expect(result.mam.total).toBe(1);
  });

  it('several countries or decades: any of them', async () => {
    const ar = await mamWith({ countries: ['AR'] }, { releaseDate: new Date('1985-06-01') });
    const fr = await mamWith({ countries: ['FR'] }, { releaseDate: new Date('1999-12-31') });
    const us = await mamWith({ countries: ['US'] }, { releaseDate: new Date('2000-01-01') });

    const byCountry = await run({ countries: ['AR', 'FR'] });
    const byDecade = await run({ decades: ['1980', '1990'] });
    const both = await run({ countries: ['FR', 'US'], decades: ['2000'] });

    expect(ids(byCountry.mam.movies)).toEqual(ids([ar, fr]));
    expect(ids(byDecade.mam.movies)).toEqual(ids([ar, fr]));
    expect(ids(both.mam.movies)).toEqual([us.id]);
  });

  it('length limits include the limit, and a movie without a length never matches', async () => {
    const at90 = await mamWith({}, { runtime: 90 });
    const at91 = await mamWith({}, { runtime: 91 });
    const at120 = await mamWith({}, { runtime: 120 });
    const at121 = await mamWith({}, { runtime: 121 });
    await mamWith({}, { runtime: null });

    expect(ids((await run({ length: 'hasta90' })).mam.movies)).toEqual([at90.id]);
    expect(ids((await run({ length: 'hasta120' })).mam.movies)).toEqual(ids([at90, at91, at120]));
    expect(ids((await run({ length: 'mas120' })).mam.movies)).toEqual([at121.id]);
  });

  it('several themes: any of them, by stored keyword', async () => {
    const heist = await mamWith({}, { keywords: ['heist', 'london, england'] });
    const robbery = await mamWith({}, { keywords: ['robbery'] });
    await mamWith({}, { keywords: ['heist gone wrong'] });

    const result = await run({ themes: ['heist', 'robbery'] });

    expect(ids(result.mam.movies)).toEqual(ids([heist, robbery]));
    expect(result.mam.total).toBe(2);
  });

  it('a director, and exact years and minutes including both ends', async () => {
    const director = await prisma.director.create({ data: { name: 'Jane Doe' } });
    const by = async (date: string, runtime: number | null) => {
      const movie = await mamWith({}, { releaseDate: new Date(date), runtime });
      await prisma.movieDirector.create({ data: { movieId: movie.id, directorId: director.id } });
      return movie;
    };
    const first = await by('1995-01-01', 80);
    const last = await by('2005-12-31', 100);
    const later = await by('2006-01-01', 101);
    const unknownLength = await by('2000-01-01', null);
    await mamWith({}, { releaseDate: new Date('2000-01-01'), runtime: 90 });

    const byDirector = await run({ directors: ['Jane Doe'] });
    const byYears = await run({ directors: ['Jane Doe'], yearFrom: 1995, yearTo: 2005 });
    const byMinutes = await run({ directors: ['Jane Doe'], minMinutes: 80, maxMinutes: 100 });

    expect(ids(byDirector.mam.movies)).toEqual(ids([first, last, later, unknownLength]));
    expect(ids(byYears.mam.movies)).toEqual(ids([first, last, unknownLength]));
    expect(ids(byMinutes.mam.movies)).toEqual(ids([first, last]));
  });

  it('theme, director, years and minutes never bring back open-lote or locked movies', async () => {
    const director = await prisma.director.create({ data: { name: 'Jane Doe' } });
    const data = { keywords: ['heist'], runtime: 90, releaseDate: new Date('2000-06-01') };
    const released = await streamable(data);
    const inOpen = await streamable(data);
    const locked = await streamable(data);
    for (const movie of [released, inOpen, locked]) {
      await prisma.movieDirector.create({ data: { movieId: movie.id, directorId: director.id } });
    }
    await closedBatch(1, [released.id, inOpen.id]);
    await openBatch(2, [inOpen.id]);

    const result = await run({
      themes: ['heist'],
      directors: ['Jane Doe'],
      yearFrom: 2000,
      yearTo: 2000,
      minMinutes: 90,
      maxMinutes: 90,
    });

    expect(ids(result.lta.movies)).toEqual([released.id]);
    expect(result.lta.total).toBe(1);
    expect(result.mam.total + result.lists.total).toBe(0);
  });

  it('combines with the picked services and the seen movies', async () => {
    const wanted = await mamWith({ genres: ['Horror'] });
    const seen = await mamWith({ genres: ['Horror'] });
    await mamWith({ genres: ['Drama'] });
    const onOther = await createMovie({ mamTotalPicks: 2, mamRank: 1 });
    await offer(onOther.id, MUBI, 'FLATRATE');
    await withData(onOther.id, { genres: ['Horror'] });

    const result = await getQueVeoMovies({
      ...base,
      providerIds: [NETFLIX],
      scope: 'servicios',
      excludeMovieIds: [seen.id],
      filters: filters({ genres: ['Horror'] }),
    });

    expect(ids(result.mam.movies)).toEqual([wanted.id]);
    expect(result.mam.total).toBe(1);
  });

  it('never brings back open-lote or locked IMDB LTA movies, and totals match every section', async () => {
    const released = await streamable();
    const releasedOther = await streamable();
    const inOpen = await streamable();
    const locked = await streamable();
    const inList = await streamable();
    const inListOther = await streamable();
    const unavailable = await createMovie();
    for (const movie of [released, inOpen, locked, inList, unavailable]) {
      await withData(movie.id, { genres: ['Horror'] });
    }
    await publishedList([inList.id, inListOther.id]);
    await closedBatch(1, [released.id, releasedOther.id, inOpen.id, unavailable.id]);
    await openBatch(2, [inOpen.id]);

    const result = await run({ genres: ['Horror'] });

    expect(ids(result.lta.movies)).toEqual([released.id]);
    expect(result.lta.total).toBe(1);
    expect(ids(result.lists.movies)).toEqual([inList.id]);
    expect(result.lists.total).toBe(1);
    expect(result.mam).toEqual({ movies: [], total: 0 });
  });
});

const only = (some: Partial<MovieFilters>): MovieFilters => ({ ...NO_MOVIE_FILTERS, ...some });

const genres = (...names: string[]) => ({
  create: names.map((name) => ({
    genre: { connectOrCreate: { where: { name }, create: { name } } },
  })),
});

const from = (code: string) => ({
  create: { country: { connectOrCreate: { where: { code }, create: { code, name: code } } } },
});

describe('getMamMovies with movie filters', () => {
  const find = async (query: Omit<Parameters<typeof getMamMovies>[0], 'page' | 'limit'>) => {
    const result = await getMamMovies({ page: 1, limit: 20, ...query });
    expect(result.pagination.totalCount).toBe(result.movies.length);
    return ids(result.movies);
  };

  it('two genres need both', async () => {
    const both = await mamMovie({ genres: genres('Comedy', 'Romance') });
    await mamMovie({ genres: genres('Comedy') });
    await mamMovie({ genres: genres('Romance') });

    expect(await find({ filters: only({ genres: ['Comedy', 'Romance'] }) })).toEqual([both.id]);
  });

  it('a decade includes both of its edges and nothing outside', async () => {
    const first = await mamMovie({ releaseDate: new Date('1990-01-01') });
    const last = await mamMovie({ releaseDate: new Date('1999-12-31') });
    await mamMovie({ releaseDate: new Date('1989-12-31') });
    await mamMovie({ releaseDate: new Date('2000-01-01') });

    expect(await find({ filters: only({ decades: ['1990'] }) })).toEqual([first.id, last.id]);
  });

  it('length includes the limit, and a movie with no stored length never matches', async () => {
    const short = await mamMovie({ runtime: 90 });
    const long = await mamMovie({ runtime: 121 });
    await mamMovie({ runtime: null });

    expect(await find({ filters: only({ length: 'hasta90' }) })).toEqual([short.id]);
    expect(await find({ filters: only({ length: 'mas120' }) })).toEqual([long.id]);
  });

  it('a theme narrows by stored keyword', async () => {
    const heist = await mamMovie({ keywords: ['heist'] });
    await mamMovie({ keywords: ['western'] });

    expect(await find({ filters: only({ themes: ['heist'] }) })).toEqual([heist.id]);
  });

  it('filters combine with title, participant and availability', async () => {
    const participant = await prisma.mamParticipant.create({
      data: { displayName: 'Ana', slug: 'ana' },
    });
    const picked = { mamPicks: { create: { participantId: participant.id, score: 1 } } };
    const comedy = { genres: genres('Comedy') };
    const wanted = await mamMovie({ title: 'Heat', ...comedy, ...picked });
    const otherTitle = await mamMovie({ title: 'Ronin', ...comedy, ...picked });
    const notPicked = await mamMovie({ title: 'Heat 2', ...comedy });
    const unavailable = await mamMovie({ title: 'Heat 3', ...comedy, ...picked });
    const otherGenre = await mamMovie({ title: 'Heat 4', genres: genres('Drama'), ...picked });
    for (const movie of [wanted, otherTitle, notPicked, otherGenre]) {
      await offer(movie.id, NETFLIX, 'FLATRATE');
    }
    await offer(unavailable.id, NETFLIX, 'RENT');

    expect(
      await find({
        title: 'heat',
        participants: 'ana',
        watch: { country: 'AR', providerIds: [], scope: 'pais' },
        filters: only({ genres: ['Comedy'] }),
      })
    ).toEqual([wanted.id]);
  });

  it('a movie with no picks never appears', async () => {
    await createMovie({ genres: genres('Comedy') });

    expect(await find({ filters: only({ genres: ['Comedy'] }) })).toEqual([]);
  });
});

describe('getUserMamPicks with movie filters', () => {
  it("country and decade narrow the member's picks", async () => {
    const user = await createUser();
    const participant = await prisma.mamParticipant.create({
      data: { displayName: 'Ana', slug: 'ana', userId: user.id },
    });
    const picked = { mamPicks: { create: { participantId: participant.id, score: 1 } } };
    const wanted = await mamMovie({
      countries: from('AR'),
      releaseDate: new Date('1995-05-05'),
      ...picked,
    });
    await mamMovie({ countries: from('US'), releaseDate: new Date('1995-05-05'), ...picked });
    await mamMovie({ countries: from('AR'), releaseDate: new Date('2005-05-05'), ...picked });
    // Matches, but is not the member's pick.
    await mamMovie({ countries: from('AR'), releaseDate: new Date('1995-05-05') });

    const result = await getUserMamPicks(user.id, {
      page: 1,
      limit: 20,
      filters: only({ countries: ['AR'], decades: ['1990'] }),
    });

    expect(ids(result.movies)).toEqual([wanted.id]);
    expect(result.pagination.totalCount).toBe(1);
  });
});

describe('syncWatchProvidersBatch fills missing genres, directors and countries', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          genres: [{ id: 80, name: 'Crime' }],
          production_countries: [{ iso_3166_1: ' us ', name: 'United States of America' }],
          credits: { crew: [{ id: 1, job: 'Director', name: 'Michael Mann' }] },
          keywords: { keywords: [] },
          translations: { translations: [] },
          'watch/providers': { results: {} },
        })
      )
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stored = async (id: number) => {
    const movie = await prisma.movie.findUniqueOrThrow({
      where: { id },
      include: {
        genres: { include: { genre: true } },
        directors: { include: { director: true } },
        countries: { include: { country: true } },
      },
    });
    return {
      genres: movie.genres.map((g) => g.genre.name),
      directors: movie.directors.map((d) => d.director.name),
      countries: movie.countries.map((c) => c.country.code),
    };
  };
  const filled = { genres: ['Crime'], directors: ['Michael Mann'], countries: ['US'] };

  it('fills two movies sharing a new director, and a second run adds nothing', async () => {
    const first = await createMovie({ tmdbId: 949 });
    const second = await createMovie({ tmdbId: 950 });

    await syncWatchProvidersBatch();
    await syncWatchProvidersBatch();

    expect(await stored(first.id)).toEqual(filled);
    expect(await stored(second.id)).toEqual(filled);
    expect(await prisma.director.count()).toBe(1);
    expect(await prisma.movieDirector.count()).toBe(2);
    expect(await prisma.movieGenre.count()).toBe(2);
    expect(await prisma.movieCountry.count()).toBe(2);
  });

  it.each(['genres', 'directors', 'countries'] as const)(
    'when only %s is missing, the other two stay as they were',
    async (missing) => {
      const movie = await createMovie({
        tmdbId: 949,
        ...(missing !== 'genres' && {
          genres: { create: { genre: { create: { name: 'Drama' } } } },
        }),
        ...(missing !== 'directors' && {
          directors: { create: { director: { create: { name: 'Agnès Varda' } } } },
        }),
        ...(missing !== 'countries' && {
          countries: { create: { country: { create: { code: 'FR', name: 'France' } } } },
        }),
      } as Parameters<typeof createMovie>[0]);

      await syncWatchProvidersBatch();

      expect(await stored(movie.id)).toEqual({
        genres: ['Drama'],
        directors: ['Agnès Varda'],
        countries: ['FR'],
        [missing]: filled[missing],
      });
    }
  );
});
