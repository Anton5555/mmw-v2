import { prisma } from '@/lib/db';
import {
  getDateSeed,
  getDailyContentType,
  selectFromArray,
  dateKeyToUTCDate,
} from '@/lib/utils/daily-recommendation';

/**
 * Make sure a recommendation exists for a date key (YYYY-MM-DD, Argentina date).
 * Create-only: an existing row is never changed, so a re-run cannot reshuffle
 * what members already saw. Used by the cron job to pre-calculate recommendations.
 */
export async function calculateAndSaveDailyRecommendation(
  dateKey: string
): Promise<{ success: boolean; type?: string; created?: boolean; error?: string }> {
  try {
    const normalizedDate = dateKeyToUTCDate(dateKey);

    const existing = await prisma.dailyRecommendation.findUnique({
      where: { date: normalizedDate },
      select: { type: true },
    });
    if (existing) {
      return { success: true, type: existing.type, created: false };
    }

    const seed = getDateSeed(dateKey);
    const contentType = getDailyContentType(seed);

    let recommendationData: {
      type: string;
      movieId?: number;
      listId?: number;
      participantId?: number;
      curatorName?: string;
      curatorImage?: string | null;
    };

    switch (contentType) {
      case 'movie': {
        // Get MAM Top 100 movies
        const topMovies = await prisma.movie.findMany({
          where: {
            mamRank: { not: null, lte: 100 },
          },
          orderBy: { mamRank: 'asc' },
        });

        if (topMovies.length === 0) {
          return { success: false, error: 'No top 100 movies found' };
        }

        const selectedMovie = selectFromArray(topMovies, seed);

        // Get a top review/quote for the movie
        const topPick = await prisma.mamPick.findFirst({
          where: {
            movieId: selectedMovie.id,
            review: { not: null },
            isSpecialMention: false,
          },
          include: {
            participant: {
              include: {
                user: {
                  select: {
                    name: true,
                    image: true,
                  },
                },
              },
            },
          },
          orderBy: { score: 'desc' },
        });

        recommendationData = {
          type: 'movie',
          movieId: selectedMovie.id,
          curatorName: topPick?.participant.user?.name || topPick?.participant.displayName,
          curatorImage: topPick?.participant.user?.image || null,
        };
        break;
      }

      case 'list': {
        // Get all lists
        const lists = await prisma.list.findMany({
          where: { status: 'PUBLISHED' },
          orderBy: { createdAt: 'desc' },
        });

        if (lists.length === 0) {
          return { success: false, error: 'No lists found' };
        }

        const selectedList = selectFromArray(lists, seed);

        // Get the creator's info
        const creator = await prisma.user.findUnique({
          where: { id: selectedList.ownerId ?? selectedList.createdBy },
          select: { name: true, image: true },
        });

        recommendationData = {
          type: 'list',
          listId: selectedList.id,
          curatorName: creator?.name || 'Comunidad',
          curatorImage: creator?.image || null,
        };
        break;
      }

      case 'participant': {
        // Get participants with picks
        const participants = await prisma.mamParticipant.findMany({
          where: {
            picks: {
              some: {
                isSpecialMention: false,
              },
            },
          },
          include: {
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
        });

        if (participants.length === 0) {
          return { success: false, error: 'No participants with picks found' };
        }

        const selectedParticipant = selectFromArray(participants, seed);

        recommendationData = {
          type: 'participant',
          participantId: selectedParticipant.id,
          curatorName: selectedParticipant.displayName,
          curatorImage: selectedParticipant.userId
            ? (
                await prisma.user.findUnique({
                  where: { id: selectedParticipant.userId },
                  select: { image: true },
                })
              )?.image || null
            : null,
        };
        break;
      }
    }

    try {
      await prisma.dailyRecommendation.create({
        data: {
          date: normalizedDate,
          type: recommendationData.type,
          movieId: recommendationData.movieId,
          listId: recommendationData.listId,
          participantId: recommendationData.participantId,
          curatorName: recommendationData.curatorName,
          curatorImage: recommendationData.curatorImage,
        },
      });
    } catch (error) {
      // A concurrent run created the row first: keep theirs.
      if ((error as { code?: string }).code === 'P2002') {
        return { success: true, type: contentType, created: false };
      }
      throw error;
    }

    return { success: true, type: contentType, created: true };
  } catch (error) {
    console.error('Error calculating daily recommendation:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
