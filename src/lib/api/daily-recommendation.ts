import { cacheLife, cacheTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { dateKeyToUTCDate } from '@/lib/utils/daily-recommendation';
import type { Movie, List, MamParticipant } from '@generated/prisma/client';

export type DailyRecommendationData =
  | {
      type: 'movie';
      movie: Omit<Movie, 'keywords' | 'overviewEs'>;
      curator?: { name: string; image?: string | null };
    }
  | {
      type: 'list';
      list: List;
      curator: { name: string; image?: string | null };
    }
  | {
      type: 'participant';
      participant: MamParticipant & {
        user: { name: string; image: string | null } | null;
        _count?: { picks: number };
      };
      curator: { name: string; image?: string | null };
    };

const recommendationInclude = {
  movie: true,
  list: true,
  participant: {
    include: {
      user: {
        select: {
          name: true,
          image: true,
        },
      },
      _count: {
        select: {
          picks: {
            where: {
              isSpecialMention: false,
            },
          },
        },
      },
    },
  },
} as const;

/**
 * Get the daily recommendation for an Argentina date key (YYYY-MM-DD).
 * The key is an argument so the cache entry changes every day. When today's row
 * is missing (cron late or skipped), the most recent earlier row is shown.
 */
export async function getDailyRecommendation(
  dateKey: string
): Promise<DailyRecommendationData | null> {
  'use cache';
  cacheTag('daily-recommendation');
  cacheLife('hours');
  const date = dateKeyToUTCDate(dateKey);

  const recommendation =
    (await prisma.dailyRecommendation.findUnique({
      where: { date },
      include: recommendationInclude,
    })) ??
    (await prisma.dailyRecommendation.findFirst({
      where: { date: { lt: date } },
      orderBy: { date: 'desc' },
      include: recommendationInclude,
    }));

  if (!recommendation) {
    return null;
  }

  const curator = recommendation.curatorName
    ? {
        name: recommendation.curatorName,
        image: recommendation.curatorImage || undefined,
      }
    : undefined;

  switch (recommendation.type) {
    case 'movie':
      if (!recommendation.movie) {
        return null;
      }
      return {
        type: 'movie',
        movie: recommendation.movie,
        curator,
      };

    case 'list':
      if (!recommendation.list) {
        return null;
      }
      // For lists, we need to get the user who created it
      const listCreator = await prisma.user.findUnique({
        where: { id: recommendation.list.createdBy },
        select: { name: true, image: true },
      });
      return {
        type: 'list',
        list: recommendation.list,
        curator: curator || {
          name: listCreator?.name || 'Comunidad',
          image: listCreator?.image || undefined,
        },
      };

    case 'participant':
      if (!recommendation.participant) {
        return null;
      }
      return {
        type: 'participant',
        participant: recommendation.participant,
        curator: curator || {
          name: recommendation.participant.displayName,
          image: recommendation.participant.user?.image || undefined,
        },
      };

    default:
      return null;
  }
}
