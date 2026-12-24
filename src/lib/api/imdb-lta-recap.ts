import { cacheTag } from 'next/cache';
import { ImdbLtaPhase } from '@generated/prisma/client';
import { prisma } from '@/lib/db';
import { getImdbLtaPhase, listOfficialRanking } from '@/lib/api/imdb-lta';
import { loadMovieBatchStates } from '@/lib/api/imdb-lta-batches';

/**
 * Season recap (`/imdb-lta/resumen`), RATING_CLOSED only.
 *
 * Unlike Estadísticas, this may compare you with the club: the season is over,
 * so group scores are public. Even so, the personal section only ever carries
 * your own scores plus club averages, never another member's individual score.
 * See DECISIONS.md "The season recap compares with the club".
 */

/** Keep in sync with update-phase.ts, which expires this tag. */
const IMDB_LTA_RECAP_TAG = 'imdb-lta-recap';

const TOP_LIST_SIZE = 3;
const TOP_TEN = 10;
/** Fewer comparable scores than this and "agreement" is noise. */
const MIN_SCORES_FOR_AGREEMENT = 3;

export type RecapMovie = {
  id: number;
  title: string;
  originalTitle: string;
  posterUrl: string;
  averageScore: number;
  ratingCount: number;
};

type RecapMovieBase = Pick<
  RecapMovie,
  'id' | 'title' | 'originalTitle' | 'posterUrl'
>;

export type ClubRecap = {
  /** Every movie that qualified (released, 5+ ratings), best first. */
  qualified: RecapMovie[];
  podium: RecapMovie[];
  top10: RecapMovie[];
  mostWatched: RecapMovie[];
  mostDivisive: { movie: RecapMovie; spread: number }[];
  mostWanted: { movie: RecapMovieBase; count: number }[];
  seasonAverage: number | null;
  totals: { lotes: number; movies: number; ratings: number; raters: number };
};

type PersonalMovieScore = { movie: RecapMovieBase; score: number };
export type PersonalClubDiff = {
  movie: RecapMovieBase;
  score: number;
  clubAverage: number;
  diff: number;
};
type PersonalNomination = {
  movie: RecapMovieBase;
  /** Null when the movie did not qualify for the ranking. */
  rank: number | null;
  of: number;
  averageScore: number | null;
  myScore: number | null;
};

export type PersonalRecap = {
  scoredCount: number;
  myAverage: number | null;
  clubAverage: number | null;
  top3: PersonalMovieScore[];
  aboveClub: PersonalClubDiff[];
  belowClub: PersonalClubDiff[];
  nominations: PersonalNomination[];
  agreement: { meanDifference: number; phrase: string } | null;
};

export type SeasonRecap = { club: ClubRecap; personal: PersonalRecap };

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function compareTitle(a: { title: string }, b: { title: string }) {
  return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
}

/** Short phrase for the mean absolute difference between you and the club. */
export function agreementPhrase(meanDifference: number): string {
  if (meanDifference <= 0.8) return 'Muy alineado';
  if (meanDifference <= 1.3) return 'Bastante alineado';
  if (meanDifference <= 2) return 'Con criterio propio';
  return 'A contramano del club';
}

export function summarizeClubRecap(input: {
  qualified: RecapMovie[];
  /** Every score on a released movie. Only used to compute spread and totals. */
  releasedScores: { userId: string; movieId: number; score: number }[];
  wantCounts: { movie: RecapMovieBase; count: number }[];
  loteCount: number;
  releasedMovieCount: number;
}): ClubRecap {
  const { qualified, releasedScores } = input;

  const scoresByMovie = new Map<number, number[]>();
  for (const row of releasedScores) {
    const list = scoresByMovie.get(row.movieId) ?? [];
    list.push(row.score);
    scoresByMovie.set(row.movieId, list);
  }

  const mostDivisive = qualified
    .map((movie) => {
      const list = scoresByMovie.get(movie.id) ?? [];
      if (list.length === 0) return null;
      const mean = list.reduce((a, b) => a + b, 0) / list.length;
      const variance =
        list.reduce((sum, s) => sum + (s - mean) ** 2, 0) / list.length;
      return { movie, spread: Math.sqrt(variance) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .toSorted(
      (a, b) =>
        b.spread - a.spread ||
        b.movie.ratingCount - a.movie.ratingCount ||
        compareTitle(a.movie, b.movie)
    )
    .slice(0, TOP_LIST_SIZE);

  const mostWatched = qualified
    .toSorted(
      (a, b) => b.ratingCount - a.ratingCount || compareTitle(a, b)
    )
    .slice(0, TOP_LIST_SIZE);

  const mostWanted = input.wantCounts
    .filter((w) => w.count > 0)
    .toSorted((a, b) => b.count - a.count || compareTitle(a.movie, b.movie))
    .slice(0, TOP_LIST_SIZE);

  const total = releasedScores.reduce((sum, r) => sum + r.score, 0);

  return {
    qualified,
    podium: qualified.slice(0, 3),
    top10: qualified.slice(0, TOP_TEN),
    mostWatched,
    mostDivisive,
    mostWanted,
    seasonAverage:
      releasedScores.length === 0
        ? null
        : round1(total / releasedScores.length),
    totals: {
      lotes: input.loteCount,
      movies: input.releasedMovieCount,
      ratings: releasedScores.length,
      raters: new Set(releasedScores.map((r) => r.userId)).size,
    },
  };
}

/**
 * `club` brings only averages. `myScores` is the viewer's own rows, so no other
 * member's individual score can reach this function.
 */
export function summarizePersonalRecap(input: {
  club: Pick<ClubRecap, 'qualified' | 'seasonAverage'>;
  movies: Map<number, RecapMovieBase>;
  myScores: { movieId: number; score: number }[];
  myNominationMovieIds: number[];
}): PersonalRecap {
  const { club, movies, myScores } = input;
  const qualifiedById = new Map(
    club.qualified.map((m, index) => [m.id, { movie: m, rank: index + 1 }])
  );

  const scored = myScores
    .map((s) => {
      const movie = movies.get(s.movieId);
      return movie ? { movie, score: s.score } : null;
    })
    .filter((x): x is PersonalMovieScore => x !== null);

  const top3 = scored
    .toSorted((a, b) => b.score - a.score || compareTitle(a.movie, b.movie))
    .slice(0, TOP_LIST_SIZE)
    .map(({ movie, score }) => ({ movie: pickBase(movie), score }));

  const diffs: PersonalClubDiff[] = [];
  for (const s of scored) {
    const q = qualifiedById.get(s.movie.id);
    if (!q) continue;
    diffs.push({
      movie: pickBase(s.movie),
      score: s.score,
      clubAverage: q.movie.averageScore,
      diff: s.score - q.movie.averageScore,
    });
  }
  const aboveClub = diffs
    .filter((d) => d.diff > 0)
    .toSorted((a, b) => b.diff - a.diff || compareTitle(a.movie, b.movie))
    .slice(0, TOP_LIST_SIZE);
  const belowClub = diffs
    .filter((d) => d.diff < 0)
    .toSorted((a, b) => a.diff - b.diff || compareTitle(a.movie, b.movie))
    .slice(0, TOP_LIST_SIZE);

  const myScoreByMovie = new Map(myScores.map((s) => [s.movieId, s.score]));
  const nominations = input.myNominationMovieIds
    .map((id) => {
      const movie = movies.get(id);
      if (!movie) return null;
      const q = qualifiedById.get(id);
      return {
        movie: pickBase(movie),
        rank: q?.rank ?? null,
        of: club.qualified.length,
        averageScore: q?.movie.averageScore ?? null,
        myScore: myScoreByMovie.get(id) ?? null,
      };
    })
    .filter((x): x is PersonalNomination => x !== null)
    .toSorted(
      (a, b) =>
        (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
        compareTitle(a.movie, b.movie)
    );

  const meanDifference =
    diffs.length >= MIN_SCORES_FOR_AGREEMENT
      ? round2(diffs.reduce((sum, d) => sum + Math.abs(d.diff), 0) / diffs.length)
      : null;

  return {
    scoredCount: scored.length,
    myAverage:
      scored.length === 0
        ? null
        : round1(scored.reduce((sum, s) => sum + s.score, 0) / scored.length),
    clubAverage: club.seasonAverage,
    top3,
    aboveClub,
    belowClub,
    nominations,
    agreement:
      meanDifference === null
        ? null
        : { meanDifference, phrase: agreementPhrase(meanDifference) },
  };
}

function pickBase(movie: RecapMovieBase): RecapMovieBase {
  return {
    id: movie.id,
    title: movie.title,
    originalTitle: movie.originalTitle,
    posterUrl: movie.posterUrl,
  };
}

const baseSelect = {
  id: true,
  title: true,
  originalTitle: true,
  posterUrl: true,
} as const;

/**
 * Club section. Same for every member, so it is cached; the phase change
 * action expires the tag. Never call this outside the RATING_CLOSED check.
 */
async function loadClubRecap(): Promise<ClubRecap> {
  'use cache';
  cacheTag(IMDB_LTA_RECAP_TAG);

  const [ranking, ratings, pinGroups, loteCount, batchStates] =
    await Promise.all([
      listOfficialRanking(),
      prisma.imdbLtaRating.findMany({
        select: { userId: true, movieId: true, score: true },
      }),
      prisma.imdbLtaSkip.groupBy({
        by: ['movieId'],
        where: { pinnedAt: { not: null } },
        _count: { _all: true },
      }),
      prisma.imdbLtaBatch.count(),
      loadMovieBatchStates(),
    ]);

  const released = new Set(
    [...batchStates.entries()]
      .filter(([, state]) => state === 'released')
      .map(([id]) => id)
  );
  const releasedPins = pinGroups.filter((g) => released.has(g.movieId));
  const pinnedMovies = await prisma.movie.findMany({
    where: { id: { in: releasedPins.map((g) => g.movieId) } },
    select: baseSelect,
  });
  const pinnedById = new Map(pinnedMovies.map((m) => [m.id, m]));

  return summarizeClubRecap({
    qualified: ranking.movies.map((m) => ({
      id: m.id,
      title: m.title,
      originalTitle: m.originalTitle,
      posterUrl: m.posterUrl,
      averageScore: m.averageScore,
      ratingCount: m.ratingCount,
    })),
    releasedScores: ratings.filter((r) => released.has(r.movieId)),
    wantCounts: releasedPins.flatMap((g) => {
      const movie = pinnedById.get(g.movieId);
      return movie ? [{ movie, count: g._count._all }] : [];
    }),
    loteCount,
    releasedMovieCount: released.size,
  });
}

async function loadPersonalRecap(
  userId: string,
  club: ClubRecap
): Promise<PersonalRecap> {
  const [myRatings, myNominations] = await Promise.all([
    prisma.imdbLtaRating.findMany({
      where: { userId },
      select: { movieId: true, score: true },
    }),
    prisma.imdbLtaNomination.findMany({
      where: { userId },
      select: { movieId: true },
    }),
  ]);

  const ids = [
    ...new Set([
      ...myRatings.map((r) => r.movieId),
      ...myNominations.map((n) => n.movieId),
    ]),
  ];
  const [movies, batchStates] = await Promise.all([
    prisma.movie.findMany({
      where: { id: { in: ids } },
      select: baseSelect,
    }),
    loadMovieBatchStates(ids),
  ]);
  const released = new Set(
    ids.filter((id) => batchStates.get(id) === 'released')
  );

  return summarizePersonalRecap({
    club,
    movies: new Map(
      movies.filter((m) => released.has(m.id)).map((m) => [m.id, m])
    ),
    myScores: myRatings.filter((r) => released.has(r.movieId)),
    myNominationMovieIds: myNominations.map((n) => n.movieId),
  });
}

/**
 * Null unless the phase is RATING_CLOSED. The page redirects on null; the check
 * lives here so no other caller can read the recap early.
 */
export async function loadSeasonRecap(
  userId: string
): Promise<SeasonRecap | null> {
  const phase = await getImdbLtaPhase();
  if (phase !== ImdbLtaPhase.RATING_CLOSED) return null;

  const club = await loadClubRecap();
  const personal = await loadPersonalRecap(userId, club);
  return { club, personal };
}
