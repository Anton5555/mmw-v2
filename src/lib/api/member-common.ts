import { cacheLife, cacheTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { getHiddenYearTopYears } from '@/lib/api/member-profile';
import { getSeenOrRatedMovieIds } from '@/lib/api/movie-seen';

// Movies in common between two members' public picks. The only private data
// read is the viewer's own; never the other member's seen marks or ratings.

const MISSING_SHOWN = 6;

/** How strong a pick is: lower `tier` first, then newer year, then position. */
type Strength = { tier: number; year: number; position: number };

type PublicPick = {
  movieId: number;
  title: string;
  posterUrl: string;
  inMam: boolean;
  /** Published years with the movie in Top 10 or Mejores vistas, newest first. */
  years: number[];
  best: Strength;
};

export type CommonMovie = {
  movieId: number;
  title: string;
  posterUrl: string;
  href: string;
  labels: string[];
};

const movieSelect = { id: true, title: true, posterUrl: true } as const;

function compareStrength(a: Strength, b: Strength) {
  return a.tier - b.tier || b.year - a.year || a.position - b.position;
}

/**
 * One member's public picks: MAM picks that are not special mentions, plus Top
 * 10 and Mejores vistas of published years. Cached per member, public data only.
 */
export async function getPublicPicks(userId: string): Promise<PublicPick[]> {
  'use cache';
  cacheTag('mam', 'year-tops');
  cacheLife('hours');

  const hiddenYears = await getHiddenYearTopYears();
  const [mamPicks, yearPicks] = await Promise.all([
    prisma.mamPick.findMany({
      where: { participant: { userId }, isSpecialMention: false },
      select: {
        score: true,
        movie: { select: { ...movieSelect, mamRank: true } },
      },
    }),
    prisma.yearTopPick.findMany({
      where: {
        participant: { userId },
        pickType: { in: ['TOP_10', 'BEST_SEEN'] },
        year: { notIn: hiddenYears },
      },
      select: {
        year: true,
        isTopPosition: true,
        position: true,
        movie: { select: movieSelect },
      },
    }),
  ]);

  const picks = new Map<number, PublicPick>();
  const add = (
    movie: { id: number; title: string; posterUrl: string },
    best: Strength
  ) => {
    let pick = picks.get(movie.id);
    if (!pick) {
      pick = {
        movieId: movie.id,
        title: movie.title,
        posterUrl: movie.posterUrl,
        inMam: false,
        years: [],
        best,
      };
      picks.set(movie.id, pick);
    }
    if (compareStrength(best, pick.best) < 0) pick.best = best;
    return pick;
  };

  for (const { score, movie } of mamPicks) {
    add(movie, {
      tier: score === 5 ? 0 : 2,
      year: 0,
      position: movie.mamRank ?? Number.MAX_SAFE_INTEGER,
    }).inMam = true;
  }
  for (const { year, isTopPosition, position, movie } of yearPicks) {
    const pick = add(movie, {
      tier: isTopPosition ? 1 : 3,
      year,
      position: position ?? Number.MAX_SAFE_INTEGER,
    });
    if (!pick.years.includes(year)) pick.years.push(year);
  }
  for (const pick of picks.values()) pick.years.sort((a, b) => b - a);

  return [...picks.values()];
}

/**
 * Every movie the user picked anywhere, Peores, special mentions, open years and
 * their own favourites included. Only call with the session user's id.
 */
async function getOwnPickedMovieIds(userId: string): Promise<number[]> {
  const where = { participant: { userId } };
  const [mam, yearTops, favorites] = await Promise.all([
    prisma.mamPick.findMany({ where, select: { movieId: true } }),
    prisma.yearTopPick.findMany({ where, select: { movieId: true } }),
    prisma.memberFavorite.findMany({ where: { userId }, select: { movieId: true } }),
  ]);
  return [...mam, ...yearTops, ...favorites].map((pick) => pick.movieId);
}

function toCard(
  pick: PublicPick,
  sources: Pick<PublicPick, 'inMam' | 'years'>
): CommonMovie {
  return {
    movieId: pick.movieId,
    title: pick.title,
    posterUrl: pick.posterUrl,
    href: pick.inMam
      ? `/mam/movie/${pick.movieId}`
      : `/year-tops/movie/${pick.movieId}`,
    labels: [
      ...(sources.inMam ? ['MAM'] : []),
      ...sources.years.map((year) => `Top del Año ${year}`),
    ],
  };
}

/** `viewerId` must be the session user's id. */
export async function getMemberCommon(
  viewerId: string,
  memberId: string
): Promise<{ shared: CommonMovie[]; missing: CommonMovie[] }> {
  if (viewerId === memberId) return { shared: [], missing: [] };

  const [theirs, mine, pickedIds, seenIds] = await Promise.all([
    getPublicPicks(memberId),
    getPublicPicks(viewerId),
    getOwnPickedMovieIds(viewerId),
    getSeenOrRatedMovieIds(viewerId),
  ]);
  const mineById = new Map(mine.map((pick) => [pick.movieId, pick]));
  const known = new Set([...pickedIds, ...seenIds]);

  const shared = theirs
    .flatMap((pick) => {
      const own = mineById.get(pick.movieId);
      if (!own) return [];
      const both = {
        inMam: pick.inMam && own.inMam,
        years: pick.years.filter((year) => own.years.includes(year)),
      };
      // The sources they share; when they share none, the member's.
      const sources = both.inMam || both.years.length > 0 ? both : pick;
      return [{ pick, sources }];
    })
    .sort(
      (a, b) =>
        Number(b.sources.inMam) - Number(a.sources.inMam) ||
        (b.sources.years[0] ?? 0) - (a.sources.years[0] ?? 0) ||
        a.pick.title.localeCompare(b.pick.title, 'es') ||
        a.pick.movieId - b.pick.movieId
    )
    .map(({ pick, sources }) => toCard(pick, sources));

  // MAM tiers (0 and 2) are not tied by title, only by id.
  const titleKey = (pick: PublicPick) =>
    pick.best.tier % 2 === 0 ? '' : pick.title;
  const missing = theirs
    .filter((pick) => !known.has(pick.movieId))
    .sort(
      (a, b) =>
        compareStrength(a.best, b.best) ||
        titleKey(a).localeCompare(titleKey(b), 'es') ||
        a.movieId - b.movieId
    )
    .slice(0, MISSING_SHOWN)
    .map((pick) => toCard(pick, pick));

  return { shared, missing };
}
