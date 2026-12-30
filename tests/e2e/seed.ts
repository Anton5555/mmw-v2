/**
 * Seeds one of the two throwaway databases:
 * `node --import tsx tests/e2e/seed.ts <season|yearEnd>`, with DATABASE_URL set.
 */
import { hashPassword } from 'better-auth/crypto';
import { prisma } from '@/lib/db';
import { dateKeyToUTCDate, getArgentinaDateKey } from '@/lib/utils/daily-recommendation';
import { createList, createMovie, createUser } from '../integration/factories';
import { assertSafeTestDatabaseUrl } from '../integration/safety';
import {
  EVENTS,
  EXTRA_RATERS,
  EXTRA_SCORES,
  HIDDEN_AVERAGE_MOVIE,
  LISTS,
  LOTES,
  MARKER,
  MEMBERS,
  PASSWORD,
  SEASON_SCORES,
  movieTitle,
  type MemberKey,
  type ServerName,
} from './data';

const variant = process.argv[2] as ServerName;
const season = variant === 'season';

const MAM_MOVIES = 34; // Two pages of 30.
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const tmdb = (file: string) => `https://image.tmdb.org/t/p/original/${file}`;
/** Served by the app itself: a list image goes through Next's image optimizer. */
const LIST_IMAGE = '/brand/mark.png';

async function seedMembers() {
  const password = await hashPassword(PASSWORD);
  for (const [key, { id, name, email }] of Object.entries(MEMBERS)) {
    await createUser({
      id,
      name,
      email,
      slug: id,
      role: key === 'nadia' ? 'admin' : 'user',
      accounts: {
        create: {
          id: `account-${id}`,
          accountId: id,
          providerId: 'credential',
          password,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
    });
  }
}

/** Created one by one, so movie N has id N. */
async function seedMovies() {
  const genre = await prisma.genre.create({ data: { name: `Drama ${MARKER}` } });
  const director = await prisma.director.create({ data: { name: `Dirección ${MARKER}` } });
  const country = await prisma.country.create({
    data: { code: 'AR', name: `Argentina ${MARKER}` },
  });

  for (const id of range(1, 52)) {
    await createMovie({
      title: movieTitle(id),
      originalTitle: movieTitle(id),
      posterUrl: tmdb(`zorzalia-${id}.jpg`),
      genres: { create: { genreId: genre.id } },
      directors: { create: { directorId: director.id } },
      countries: { create: { countryId: country.id } },
    });
  }
}

async function seedMam() {
  const participant = (key: MemberKey) =>
    prisma.mamParticipant.create({
      data: { displayName: MEMBERS[key].name, slug: key, userId: key },
    });
  const abril = await participant('abril');
  const bruno = await participant('bruno');
  const emma = await participant('emma');

  const picks = (participantId: number, movies: number[]) =>
    movies.map((movieId) => ({
      participantId,
      movieId,
      score: movieId === 1 ? 5 : 1,
      review: movieId <= 3 ? `Reseña ${MARKER} de la ${movieId}` : null,
    }));
  await prisma.mamPick.createMany({
    data: [
      ...picks(abril.id, range(1, 6)),
      ...picks(bruno.id, range(1, MAM_MOVIES)),
      ...picks(emma.id, range(1, 3)),
      {
        participantId: emma.id,
        movieId: 20,
        score: 0,
        isSpecialMention: true,
        review: `Mención ${MARKER}`,
      },
    ],
  });

  // The cached metrics, computed as scripts/refresh-mam-scores.ts does.
  const movies = await prisma.movie.findMany({
    where: { mamPicks: { some: {} } },
    select: { id: true, title: true, mamPicks: { select: { score: true } } },
  });
  const ranked = movies
    .map(({ id, title, mamPicks }) => ({
      id,
      title,
      picks: mamPicks.length,
      points: mamPicks.reduce((sum, pick) => sum + pick.score, 0),
    }))
    .toSorted(
      (a, b) => b.points - a.points || b.picks - a.picks || a.title.localeCompare(b.title)
    );
  for (const [index, movie] of ranked.entries()) {
    await prisma.movie.update({
      where: { id: movie.id },
      data: {
        mamTotalPicks: movie.picks,
        mamTotalPoints: movie.points,
        mamAverageScore: Math.round((movie.points / movie.picks) * 100) / 100,
        mamRank: index + 1,
      },
    });
  }

  await prisma.movieSeen.create({ data: { userId: 'abril', movieId: 3 } });
}

async function seedLists() {
  const published = await createList({
    name: LISTS.published,
    description: `Descripción ${MARKER}`,
    imgUrl: LIST_IMAGE,
    createdBy: MEMBERS.nadia.name,
    // No URL: the page would load Letterboxd's logo through the server.
    letterboxdUrl: '',
  });
  await prisma.movieList.createMany({
    data: range(35, 40).map((movieId) => ({ movieId, listId: published.id })),
  });

  if (season) return;
  const open = await createList({
    name: LISTS.open,
    description: `Descripción ${MARKER}`,
    imgUrl: LIST_IMAGE,
    createdBy: MEMBERS.nadia.name,
    letterboxdUrl: '',
    status: 'OPEN',
    ownerId: 'nadia',
  });
  await prisma.movieList.createMany({
    data: [
      { movieId: 39, listId: open.id, addedById: 'dante' },
      { movieId: 40, listId: open.id, addedById: 'nadia' },
    ],
  });
}

/** Without accounts: they only rate, so the club's figures stand out. */
async function seedExtraRatings() {
  for (const n of range(1, EXTRA_RATERS)) {
    const id = `relleno-${n}`;
    await createUser({ id, name: `Relleno ${MARKER} ${n}`, email: `${id}@zorzalia.test`, slug: id });
  }
  await prisma.imdbLtaRating.createMany({
    data: range(1, EXTRA_RATERS).flatMap((n) =>
      EXTRA_SCORES.map(([movieId, score]) => ({ userId: `relleno-${n}`, movieId, score }))
    ),
  });
}

async function seedImdbLta() {
  // A migration already creates the row.
  const phase = season ? 'RATING_OPEN' : 'RATING_CLOSED';
  await prisma.imdbLtaConfig.upsert({
    where: { id: 1 },
    create: { id: 1, phase },
    update: { phase },
  });

  const nominations: [MemberKey, number[]][] = [
    ['nadia', [HIDDEN_AVERAGE_MOVIE, 42, 43, 44, 45, 46]],
    ['abril', [HIDDEN_AVERAGE_MOVIE, 47]],
    ['emma', [47, 48, 49, 50, 51]],
  ];
  for (const [userId, movieIds] of nominations) {
    await prisma.imdbLtaNominationList.create({
      data: {
        userId,
        submittedAt: new Date('2026-11-01T15:00:00Z'),
        nominations: { create: movieIds.map((movieId) => ({ userId, movieId })) },
      },
    });
  }

  const lote = (number: number, movieIds: number[], closedAt: string | null) =>
    prisma.imdbLtaBatch.create({
      data: {
        number,
        status: closedAt ? 'CLOSED' : 'OPEN',
        openedAt: new Date('2026-11-10T15:00:00Z'),
        closedAt: closedAt ? new Date(closedAt) : null,
        announcedAt: new Date('2026-11-10T15:00:00Z'),
        movies: {
          create: movieIds.map((movieId, position) => ({ movieId, position })),
        },
      },
    });
  await lote(1, LOTES[0], '2026-12-01T15:00:00Z');
  await lote(2, LOTES[1], season ? null : '2026-12-20T15:00:00Z');
  if (season) await seedExtraRatings();

  // Abril: 1 of 4 in the open lote. Bruno: all of it.
  const scores = [...SEASON_SCORES];
  if (!season) {
    // Five or more ratings, so the ranking and the recap have content.
    for (const [index, userId] of (['clara', 'dante', 'nadia', 'bruno', 'emma'] as const).entries()) {
      for (const movieId of [44, 45, 46]) {
        scores.push([userId, movieId, 4 + ((index + movieId) % 6)]);
      }
    }
    scores.push(['clara', HIDDEN_AVERAGE_MOVIE, 9], ['dante', HIDDEN_AVERAGE_MOVIE, 6]);
  }
  await prisma.imdbLtaRating.createMany({
    data: scores.map(([userId, movieId, score]) => ({
      userId,
      movieId,
      score,
      createdAt: new Date('2026-12-05T15:00:00Z'),
    })),
  });
  await prisma.imdbLtaSkip.create({ data: { userId: 'bruno', movieId: 50 } });

  await prisma.imdbLtaTriviaGame.create({
    data: {
      number: 1,
      movieId: 44,
      status: 'SOLVED',
      backdropPath: '/zorzalia-fondo.jpg',
      focusX: 0.5,
      focusY: 0.5,
      createdById: 'nadia',
      winnerUserId: 'emma',
      startedAt: new Date('2026-12-02T15:00:00Z'),
      finishedAt: new Date('2026-12-03T15:00:00Z'),
    },
  });
}

async function seedCalendarAndHome() {
  const event = (
    title: string,
    day: number,
    month: number,
    year: number | null,
    type: 'IN_PERSON' | 'BIRTHDAY' = 'IN_PERSON',
    time?: string
  ) => ({
    id: title,
    title,
    day,
    month,
    year,
    type,
    time: time ? new Date(time) : null,
    createdBy: 'nadia',
  });

  await prisma.event.createMany({
    data: season
      ? [
          // Both at 21:00 in Argentina, the next day in Madrid.
          event(EVENTS.today, 15, 12, 2026, 'IN_PERSON', '2026-12-16T00:00:00Z'),
          event(EVENTS.later, 22, 12, 2026, 'IN_PERSON', '2026-12-23T00:00:00Z'),
        ]
      : [
          event(EVENTS.january, 5, 1, 2027),
          event(EVENTS.januaryBirthday, 10, 1, null, 'BIRTHDAY'),
        ],
  });

  await prisma.dailyRecommendation.create({
    data: {
      date: dateKeyToUTCDate(getArgentinaDateKey(new Date())),
      type: 'movie',
      movieId: 1,
      curatorName: MEMBERS.bruno.name,
    },
  });

  // Something for ¿Qué veo hoy?, in the default country.
  await prisma.watchProvider.create({
    data: { id: 8, name: `Plataforma ${MARKER}`, logoPath: '/zorzalia-logo.jpg' },
  });
  await prisma.movieWatchOffer.createMany({
    data: [1, 2, 35].map((movieId) => ({
      movieId,
      country: 'AR',
      providerId: 8,
      kind: 'FLATRATE' as const,
    })),
  });
}

async function seedYearTops() {
  const participant = (key: MemberKey) =>
    prisma.yearTopParticipant.create({
      data: { displayName: MEMBERS[key].name, slug: key, userId: key },
    });
  const abril = await participant('abril');
  const emma = await participant('emma');

  const picks = [
    ['TOP_10', 35],
    ['TOP_10', 36],
    ['BEST_SEEN', 37],
    ['WORST_3', 38],
    ['WORST_3', 35],
  ] as const;
  await prisma.yearTopPick.createMany({
    data: [abril, emma].flatMap(({ id: participantId }) =>
      picks.map(([pickType, movieId]) => ({ participantId, movieId, pickType, year: 2025 }))
    ),
  });
  await prisma.yearTopMovieStats.createMany({
    data: picks.map(([pickType, movieId]) => ({
      movieId,
      pickType,
      year: 2025,
      totalPoints: 2,
    })),
  });
  // This year's lists are being written.
  await prisma.yearTopSeason.create({ data: { year: 2026 } });
}

async function seedOscars() {
  const edition = (year: number, isActive: boolean, ceremonyDate: string) =>
    prisma.oscarEdition.create({
      data: {
        year,
        isActive,
        ceremonyDate: new Date(ceremonyDate),
        categories: {
          create: {
            name: `Categoría ${MARKER}`,
            slug: 'categoria',
            order: 1,
            nominees: {
              create: [{ name: `Nominada ${MARKER} A` }, { name: `Nominada ${MARKER} B` }],
            },
          },
        },
      },
      include: { categories: { include: { nominees: true } } },
    });

  // Each ballot goes in at 01:00Z, still the day before in Argentina, so a date
  // formatted in the server's UTC shows the wrong day.
  for (const [created, submittedAt] of [
    [await edition(2025, false, '2025-03-02T23:00:00Z'), '2025-03-01T01:00:00Z'],
    // Year end: its ceremony is still to come, 14 March at 21:00 in Argentina.
    [
      await edition(2026, true, season ? '2026-03-15T23:00:00Z' : '2027-03-15T00:00:00Z'),
      '2026-03-10T01:00:00Z',
    ],
  ] as const) {
    const category = created.categories[0];
    const winner = category.nominees[0];
    await prisma.oscarCategory.update({
      where: { id: category.id },
      data: { winnerId: winner.id },
    });
    await prisma.oscarBallot.create({
      data: {
        userId: 'emma',
        editionId: created.id,
        score: 1,
        submittedAt: new Date(submittedAt),
        picks: { create: { categoryId: category.id, nomineeId: winner.id } },
      },
    });
  }
}

async function main() {
  assertSafeTestDatabaseUrl(process.env.DATABASE_URL!);
  await seedMembers();
  await seedMovies();
  await seedMam();
  await seedLists();
  await seedImdbLta();
  await seedCalendarAndHome();
  await seedYearTops();
  await seedOscars();
  await prisma.$disconnect();
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
