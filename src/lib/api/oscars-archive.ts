import { cacheLife, cacheTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { getOscarLeaderboard, type LeaderboardEntry } from '@/lib/api/oscars';

/**
 * The only place the archive visibility rule lives: an edition is closed once
 * its ceremony has passed (`ceremonyDate` set and not in the future), or it is
 * inactive with no ceremony date. Inactive with a future date is a draft or a
 * paused edition and stays open. Per-member ballots are shown only for closed
 * editions, so late voters cannot copy others (DECISIONS "Oscar ballots are
 * one-shot").
 */
export function isEditionClosed(
  edition: { ceremonyDate: Date | null; isActive: boolean },
  now: Date,
): boolean {
  if (edition.ceremonyDate == null) return !edition.isActive;
  return new Date(edition.ceremonyDate).getTime() <= now.getTime();
}

export type EditionSummary = {
  id: number;
  year: number;
  ceremonyDate: Date | null;
  isActive: boolean;
  ballots: number;
  categories: number;
  categoriesWithWinner: number;
  /** Everyone with the top score; empty when nobody has scored. */
  winners: { names: string[]; score: number } | null;
};

/**
 * Every edition with its headline numbers. Cached; the time check lives in
 * `getArchivedEditions` so "closed" never freezes inside the cache.
 */
async function getEditionSummaries(): Promise<EditionSummary[]> {
  'use cache';
  cacheTag('oscars');
  cacheLife('hours');

  const editions = await prisma.oscarEdition.findMany({
    orderBy: { year: 'desc' },
    select: {
      id: true,
      year: true,
      ceremonyDate: true,
      isActive: true,
      categories: { select: { winnerId: true } },
      ballots: {
        select: { score: true, user: { select: { name: true } } },
      },
    },
  });

  return editions.map((edition) => {
    const topScore = Math.max(0, ...edition.ballots.map((b) => b.score ?? 0));
    const winners =
      topScore > 0
        ? {
            score: topScore,
            names: edition.ballots
              .filter((b) => (b.score ?? 0) === topScore)
              .map((b) => b.user.name ?? 'Usuario'),
          }
        : null;

    return {
      id: edition.id,
      year: edition.year,
      ceremonyDate: edition.ceremonyDate,
      isActive: edition.isActive,
      ballots: edition.ballots.length,
      categories: edition.categories.length,
      categoriesWithWinner: edition.categories.filter(
        (c) => c.winnerId != null,
      ).length,
      winners,
    };
  });
}

/**
 * Editions whose ceremony is over, newest first. Editions with no ballots are
 * skipped: a never-played draft is not a past edition. Pass `now` from the page.
 */
export async function getArchivedEditions(
  now: Date,
): Promise<EditionSummary[]> {
  const editions = await getEditionSummaries();
  return editions
    .filter((edition) => edition.ballots > 0 && isEditionClosed(edition, now))
    .sort((a, b) => b.year - a.year);
}

type EditionMeta = {
  id: number;
  year: number;
  ceremonyDate: Date | null;
  isActive: boolean;
};

async function getEditionMeta(year: number): Promise<EditionMeta | null> {
  'use cache';
  cacheTag('oscars');
  cacheLife('hours');

  const edition = await prisma.oscarEdition.findUnique({
    where: { year },
    select: { id: true, year: true, ceremonyDate: true, isActive: true },
  });
  return edition;
}

export type ArchiveCategory = {
  id: number;
  name: string;
  winner: { nomineeId: number; name: string; filmTitle: string | null } | null;
  /** Members who picked the winner. Empty while the category has no winner. */
  hitUsers: { userId: string; userName: string }[];
};

export type ArchiveBallot = {
  userId: string;
  userName: string;
  picks: { categoryId: number; nomineeId: number }[];
};

export type EditionArchive = {
  edition: EditionMeta;
  categories: ArchiveCategory[];
  nominees: Record<number, { name: string; filmTitle: string | null }>;
  categoriesWithWinner: number;
  leaderboard: LeaderboardEntry[];
  ballots: ArchiveBallot[];
};

async function getEditionArchive(edition: EditionMeta): Promise<EditionArchive> {
  'use cache';
  cacheTag('oscars', `oscars:${edition.year}`);
  cacheLife('hours');

  const [categories, picks, leaderboard] = await Promise.all([
    prisma.oscarCategory.findMany({
      where: { editionId: edition.id },
      select: {
        id: true,
        name: true,
        winnerId: true,
        nominees: {
          select: { id: true, name: true, filmTitle: true },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: { order: 'asc' },
    }),
    prisma.oscarPick.findMany({
      where: { ballot: { editionId: edition.id } },
      select: {
        categoryId: true,
        nomineeId: true,
        ballot: { select: { userId: true } },
      },
    }),
    getOscarLeaderboard(edition.id),
  ]);

  const nameByUserId = new Map(leaderboard.map((e) => [e.userId, e.userName]));

  const picksByUser = new Map<string, ArchiveBallot['picks']>();
  for (const pick of picks) {
    const list = picksByUser.get(pick.ballot.userId) ?? [];
    list.push({ categoryId: pick.categoryId, nomineeId: pick.nomineeId });
    picksByUser.set(pick.ballot.userId, list);
  }

  const nominees: EditionArchive['nominees'] = {};
  for (const category of categories) {
    for (const nominee of category.nominees) {
      nominees[nominee.id] = {
        name: nominee.name,
        filmTitle: nominee.filmTitle,
      };
    }
  }

  const archiveCategories: ArchiveCategory[] = categories.map((category) => {
    const winnerNominee =
      category.winnerId != null
        ? category.nominees.find((n) => n.id === category.winnerId)
        : undefined;
    const hitUsers =
      winnerNominee == null
        ? []
        : picks
            .filter(
              (p) =>
                p.categoryId === category.id &&
                p.nomineeId === winnerNominee.id,
            )
            .map((p) => ({
              userId: p.ballot.userId,
              userName: nameByUserId.get(p.ballot.userId) ?? 'Usuario',
            }));

    return {
      id: category.id,
      name: category.name,
      winner: winnerNominee
        ? {
            nomineeId: winnerNominee.id,
            name: winnerNominee.name,
            filmTitle: winnerNominee.filmTitle,
          }
        : null,
      hitUsers,
    };
  });

  return {
    edition,
    categories: archiveCategories,
    nominees,
    categoriesWithWinner: archiveCategories.filter((c) => c.winner).length,
    leaderboard,
    ballots: leaderboard.map((entry) => ({
      userId: entry.userId,
      userName: entry.userName,
      picks: picksByUser.get(entry.userId) ?? [],
    })),
  };
}

/**
 * Archive data for one edition, or null when it does not exist or is not
 * closed yet. Ballots and picks are only read after the closed check, so an
 * open edition never exposes per-member picks.
 */
export async function getClosedEditionArchive(
  year: number,
  now: Date,
): Promise<EditionArchive | null> {
  const edition = await getEditionMeta(year);
  if (!edition || !isEditionClosed(edition, now)) return null;
  return getEditionArchive(edition);
}

/**
 * Whether to offer "Ediciones anteriores": true when the archive holds an
 * edition other than the active one (or any edition when none is active).
 */
export async function hasArchiveLink(
  activeEditionId: number | null,
  now: Date,
): Promise<boolean> {
  const editions = await getArchivedEditions(now);
  return editions.some((edition) => edition.id !== activeEditionId);
}
