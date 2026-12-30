import { cacheLife, cacheTag } from 'next/cache';
import type { ListStatus, YearTopPickType } from '@generated/prisma/client';
import { prisma } from '@/lib/db';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import { isEditionClosed } from '@/lib/api/oscars-archive';
import { rankScores } from '@/lib/oscars/rank-scores';

/**
 * Member profile data (`/miembro/[slug]`). Everything here is plain card fields.
 *
 * IMDB LTA rule (DECISIONS "Profiles show LTA nominations only after the season
 * closes, never scores"): the only LTA data is trivia wins and, once the phase
 * is RATING_CLOSED, the movies the member nominated. Never ratings, averages,
 * rating counts, rankings, skips, pins or batches, not even the member's own.
 */

const MAM_PICKS_SHOWN = 12;
const REVIEW_EXCERPT_LENGTH = 160;

export type MemberIdentity = {
  id: string;
  slug: string | null;
  name: string;
  image: string | null;
  createdAt: Date;
};

export type MemberRouteResolution =
  | { kind: 'notFound' }
  | { kind: 'redirect'; slug: string }
  | { kind: 'member'; member: MemberIdentity };

const identitySelect = {
  id: true,
  slug: true,
  name: true,
  image: true,
  createdAt: true,
  banned: true,
} as const;

type IdentityRow = MemberIdentity & { banned: boolean | null };

function toIdentity(row: IdentityRow): MemberIdentity {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    image: row.image,
    createdAt: row.createdAt,
  };
}

/**
 * Resolves the `/miembro/[param]` segment. A slug renders the member. An id
 * redirects to the slug when the member has one (and renders when not, so a
 * failed slug assignment never hides a member). Banned members have no profile.
 * Not cached: it must see bans and new slugs right away.
 */
export async function resolveMemberParam(
  param: string
): Promise<MemberRouteResolution> {
  const bySlug = await prisma.user.findUnique({
    where: { slug: param },
    select: identitySelect,
  });
  if (bySlug) {
    return bySlug.banned
      ? { kind: 'notFound' }
      : { kind: 'member', member: toIdentity(bySlug) };
  }

  const byId = await prisma.user.findUnique({
    where: { id: param },
    select: identitySelect,
  });
  if (!byId || byId.banned) return { kind: 'notFound' };
  if (byId.slug) return { kind: 'redirect', slug: byId.slug };
  return { kind: 'member', member: toIdentity(byId) };
}

type MemberMamPick = {
  movieId: number;
  title: string;
  posterUrl: string;
  isTop: boolean;
  reviewExcerpt: string | null;
};

type MemberYearTopGroup = {
  type: YearTopPickType;
  picks: {
    movieId: number;
    title: string;
    posterUrl: string;
    isTopPosition: boolean;
    /** Rank inside TOP_10 / WORST_3 for submitted years; null when imported. */
    position: number | null;
  }[];
};

export type MemberOscarRow = {
  year: number;
  ceremonyDate: Date | null;
  isActive: boolean;
  score: number;
  rank: number;
  categoriesWithWinner: number;
};

export type MemberProfile = {
  mam: {
    slug: string;
    chosen: number;
    top: number;
    mentions: number;
    picks: MemberMamPick[];
  } | null;
  yearTops: {
    year: number;
    participantSlug: string;
    groups: MemberYearTopGroup[];
  }[];
  lists: {
    owned: { id: number; name: string; status: ListStatus }[];
    contributed: { id: number; name: string; count: number }[];
  };
  oscars: MemberOscarRow[];
  trivia: { number: number; movieTitle: string }[];
  /** null = the section is absent (the season is not closed). */
  ltaNominations:
    { movieId: number; title: string; posterUrl: string }[] | null;
};

const YEAR_TOP_TYPE_ORDER: YearTopPickType[] = [
  'TOP_10',
  'BEST_SEEN',
  'WORST_3',
];

function excerpt(review: string | null): string | null {
  const text = review?.trim();
  if (!text) return null;
  return text.length > REVIEW_EXCERPT_LENGTH
    ? `${text.slice(0, REVIEW_EXCERPT_LENGTH).trimEnd()}…`
    : text;
}

async function loadMam(userId: string): Promise<MemberProfile['mam']> {
  const participant = await prisma.mamParticipant.findUnique({
    where: { userId },
    select: {
      slug: true,
      picks: {
        select: {
          score: true,
          review: true,
          isSpecialMention: true,
          movie: {
            select: { id: true, title: true, posterUrl: true, mamRank: true },
          },
        },
      },
    },
  });
  if (!participant) return null;

  const chosen = participant.picks.filter((p) => !p.isSpecialMention);
  const mentions = participant.picks.length - chosen.length;
  const topScore = (p: { score: number }) => (p.score === 5 ? 1 : 0);
  const rankOf = (p: { movie: { mamRank: number | null } }) =>
    p.movie.mamRank ?? Number.MAX_SAFE_INTEGER;

  const picks = [...chosen]
    .sort(
      (a, b) =>
        topScore(b) - topScore(a) ||
        rankOf(a) - rankOf(b) ||
        a.movie.id - b.movie.id
    )
    .slice(0, MAM_PICKS_SHOWN)
    .map((p) => ({
      movieId: p.movie.id,
      title: p.movie.title,
      posterUrl: p.movie.posterUrl,
      isTop: p.score === 5,
      reviewExcerpt: excerpt(p.review),
    }));

  return {
    slug: participant.slug,
    chosen: chosen.length,
    top: chosen.filter((p) => p.score === 5).length,
    mentions,
    picks,
  };
}

/**
 * Years whose picks are never shown to anyone (BUSINESS_LOGIC "Year tops"):
 * every season that is not published.
 */
export async function getHiddenYearTopYears(): Promise<number[]> {
  const seasons = await prisma.yearTopSeason.findMany({
    where: { status: { not: 'PUBLISHED' } },
    select: { year: true },
  });
  return seasons.map((season) => season.year);
}

async function loadYearTops(
  userId: string
): Promise<MemberProfile['yearTops']> {
  // Hidden years stay hidden on the member's own profile too.
  const hiddenYears = await getHiddenYearTopYears();
  const participants = await prisma.yearTopParticipant.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: {
      slug: true,
      picks: {
        where: { year: { notIn: hiddenYears } },
        select: {
          year: true,
          pickType: true,
          isTopPosition: true,
          position: true,
          movie: { select: { id: true, title: true, posterUrl: true } },
        },
      },
    },
  });

  const years = new Map<
    number,
    {
      participantSlug: string;
      picks: Map<YearTopPickType, MemberYearTopGroup['picks']>;
    }
  >();
  for (const participant of participants) {
    for (const pick of participant.picks) {
      let entry = years.get(pick.year);
      if (!entry) {
        entry = { participantSlug: participant.slug, picks: new Map() };
        years.set(pick.year, entry);
      }
      const group = entry.picks.get(pick.pickType) ?? [];
      group.push({
        movieId: pick.movie.id,
        title: pick.movie.title,
        posterUrl: pick.movie.posterUrl,
        isTopPosition: pick.isTopPosition,
        position: pick.position,
      });
      entry.picks.set(pick.pickType, group);
    }
  }

  return [...years.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, entry]) => ({
      year,
      participantSlug: entry.participantSlug,
      groups: YEAR_TOP_TYPE_ORDER.flatMap((type) => {
        const picks = entry.picks.get(type);
        if (!picks) return [];
        return [
          {
            type,
            picks: [...picks].sort(
              (a, b) =>
                // Submitted years have a stored rank; imported ones only the #1 flag.
                (a.position ?? Infinity) - (b.position ?? Infinity) ||
                Number(b.isTopPosition) - Number(a.isTopPosition) ||
                a.title.localeCompare(b.title, 'es')
            ),
          },
        ];
      }),
    }));
}

async function loadLists(userId: string): Promise<MemberProfile['lists']> {
  const [owned, contributions] = await Promise.all([
    prisma.list.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, status: true },
    }),
    // Ownerless (old) lists never count, and neither do the member's own.
    prisma.movieList.groupBy({
      by: ['listId'],
      where: {
        addedById: userId,
        list: {
          AND: [{ ownerId: { not: null } }, { ownerId: { not: userId } }],
        },
      },
      _count: { _all: true },
    }),
  ]);

  const contributedLists =
    contributions.length > 0
      ? await prisma.list.findMany({
          where: { id: { in: contributions.map((c) => c.listId) } },
          orderBy: { createdAt: 'desc' },
          select: { id: true, name: true },
        })
      : [];
  const counts = new Map(contributions.map((c) => [c.listId, c._count._all]));

  return {
    owned,
    contributed: contributedLists.map((l) => ({
      id: l.id,
      name: l.name,
      count: counts.get(l.id) ?? 0,
    })),
  };
}

async function loadOscars(userId: string): Promise<MemberOscarRow[]> {
  const editions = await prisma.oscarEdition.findMany({
    where: { ballots: { some: { userId } } },
    orderBy: { year: 'desc' },
    select: {
      year: true,
      ceremonyDate: true,
      isActive: true,
      // Scores only, to rank the member; nothing here reaches the client.
      ballots: {
        select: { userId: true, score: true },
        orderBy: [
          { score: { sort: 'desc', nulls: 'last' } },
          { submittedAt: 'asc' },
        ],
      },
      categories: { where: { winnerId: { not: null } }, select: { id: true } },
    },
  });

  return editions.map((edition) => {
    const ranks = rankScores(edition.ballots.map((b) => b.score));
    const index = edition.ballots.findIndex((b) => b.userId === userId);
    return {
      year: edition.year,
      ceremonyDate: edition.ceremonyDate,
      isActive: edition.isActive,
      score: edition.ballots[index]?.score ?? 0,
      rank: ranks[index] ?? 1,
      categoriesWithWinner: edition.categories.length,
    };
  });
}

async function loadTrivia(userId: string): Promise<MemberProfile['trivia']> {
  const games = await prisma.imdbLtaTriviaGame.findMany({
    where: { winnerUserId: userId, status: 'SOLVED' },
    orderBy: { number: 'desc' },
    select: { number: true, movie: { select: { title: true } } },
  });
  return games.map((g) => ({ number: g.number, movieTitle: g.movie.title }));
}

async function loadLtaNominations(
  userId: string
): Promise<MemberProfile['ltaNominations']> {
  if ((await getImdbLtaPhase()) !== 'RATING_CLOSED') return null;

  // Movie fields only: never ratings, skips, pins or nomination counts.
  const rows = await prisma.imdbLtaNomination.findMany({
    where: { userId },
    select: { movie: { select: { id: true, title: true, posterUrl: true } } },
  });
  return rows
    .map((r) => ({
      movieId: r.movie.id,
      title: r.movie.title,
      posterUrl: r.movie.posterUrl,
    }))
    .sort((a, b) => a.title.localeCompare(b.title, 'es'));
}

/**
 * All sections of a member's profile. Cached for hours; the mutations that
 * change a section call `updateTag` for the tag it owns (see the plan).
 * "Is this edition closed?" depends on the clock, so it is applied afterwards
 * by `presentOscarRows`, not inside the cache.
 */
export async function getMemberProfile(userId: string): Promise<MemberProfile> {
  'use cache';
  cacheTag(
    `member:${userId}`,
    'mam',
    'oscars',
    'lists',
    'imdb-lta-phase',
    // Publishing or opening a Top del Año season changes which years show.
    'year-tops',
    'year-tops'
  );
  cacheLife('hours');

  const [mam, yearTops, lists, oscars, trivia, ltaNominations] =
    await Promise.all([
      loadMam(userId),
      loadYearTops(userId),
      loadLists(userId),
      loadOscars(userId),
      loadTrivia(userId),
      loadLtaNominations(userId),
    ]);

  return { mam, yearTops, lists, oscars, trivia, ltaNominations };
}

export type PresentedOscarRow =
  | { year: number; closed: false }
  | {
      year: number;
      closed: true;
      score: number;
      rank: number;
      categoriesWithWinner: number;
      isWinner: boolean;
    };

/**
 * Drops score and rank for editions whose ceremony has not passed: those show
 * only "Votó". `isWinner` follows the leaderboard: rank 1 with a score above 0.
 */
export function presentOscarRows(
  rows: MemberOscarRow[],
  now: Date
): PresentedOscarRow[] {
  return rows.map((row) =>
    isEditionClosed(row, now)
      ? {
          year: row.year,
          closed: true,
          score: row.score,
          rank: row.rank,
          categoriesWithWinner: row.categoriesWithWinner,
          isWinner: row.rank === 1 && row.score > 0,
        }
      : { year: row.year, closed: false }
  );
}
