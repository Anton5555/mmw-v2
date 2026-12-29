import { cacheTag } from 'next/cache';
import { prisma } from '@/lib/db';
import {
  yearTopMovieQuerySchema,
  type YearTopMovieQuery,
  type YearTopMovieWithPicks,
} from '@/lib/validations/year-top';
import { titleSearchWhere } from '@/lib/api/movie-search';
import { Prisma, YearTopPickType } from '@generated/prisma/client';

/**
 * A year is public when it has no season row (imported years: 2022-2025) or
 * its season is PUBLISHED. Picks of an open or closed season stay private.
 */
async function isYearPublished(year: number): Promise<boolean> {
  const season = await prisma.yearTopSeason.findUnique({
    where: { year },
    select: { status: true },
  });
  return !season || season.status === 'PUBLISHED';
}

/** Years that have picks and are public, newest first. */
export async function getPublishedYears(): Promise<number[]> {
  'use cache';
  cacheTag('year-tops');

  const hidden = await prisma.yearTopSeason.findMany({
    where: { status: { not: 'PUBLISHED' } },
    select: { year: true },
  });
  const years = await prisma.yearTopPick.findMany({
    where: { year: { notIn: hidden.map((s) => s.year) } },
    select: { year: true },
    distinct: ['year'],
    orderBy: { year: 'desc' },
  });
  return years.map((y) => y.year);
}

const COVERS_PER_LIST = 2;

type YearTopListSlug = 'top-10' | 'best-seen' | 'worst-3' | 'best-and-worst';

export type YearTopCover = { id: number; posterUrl: string };

export type YearTopCovers = Record<number, Record<YearTopListSlug, YearTopCover[]>>;

/**
 * The first movies of each list of every public year, in the order
 * `getYearTopMovies` uses, for the cards on /year-tops.
 */
export async function getYearTopCovers(): Promise<YearTopCovers> {
  'use cache';
  cacheTag('year-tops');

  const years = await getPublishedYears();
  // Title order comes from the database, so ties keep its collation: the
  // sorts below are stable.
  const stats = await prisma.yearTopMovieStats.findMany({
    where: { year: { in: years }, totalPoints: { gt: 0 } },
    select: {
      year: true,
      pickType: true,
      totalPoints: true,
      movie: { select: { id: true, releaseDate: true, posterUrl: true } },
    },
    orderBy: { movie: { title: 'asc' } },
  });

  const covers: YearTopCovers = {};
  for (const year of years) {
    const ofYear = stats.filter((s) => s.year === year);
    const byPoints = (pickType: YearTopPickType) =>
      ofYear
        .filter((s) => s.pickType === pickType)
        .sort((a, b) => b.totalPoints - a.totalPoints)
        .map((s) => s.movie);
    const top10 = byPoints(YearTopPickType.TOP_10);
    const worst3 = byPoints(YearTopPickType.WORST_3);
    const worst3Ids = new Set(worst3.map((m) => m.id));
    const dual = ofYear
      .filter((s) => s.pickType === YearTopPickType.TOP_10 && worst3Ids.has(s.movie.id))
      .map((s) => s.movie)
      .sort((a, b) => b.releaseDate.getTime() - a.releaseDate.getTime());
    const first = (movies: typeof top10) =>
      movies.slice(0, COVERS_PER_LIST).map(({ id, posterUrl }) => ({ id, posterUrl }));

    covers[year] = {
      'top-10': first(top10),
      'best-seen': first(byPoints(YearTopPickType.BEST_SEEN)),
      'worst-3': first(worst3),
      'best-and-worst': first(dual),
    };
  }
  return covers;
}

/**
 * Get all YearTop participants for a specific year
 * Returns participants who have picks in the given year
 */
export async function getYearTopParticipants(year: number) {
  'use cache';
  cacheTag('year-tops');
  if (!(await isYearPublished(year))) return [];
  // Get distinct participant IDs that have picks in this year
  const participantIds = await prisma.yearTopPick.findMany({
    where: {
      year,
    },
    select: {
      participantId: true,
    },
    distinct: ['participantId'],
  });

  const ids = participantIds.map((p) => p.participantId);

  return await prisma.yearTopParticipant.findMany({
    where: {
      id: {
        in: ids,
      },
    },
    include: {
      user: {
        select: {
          image: true,
          name: true,
        },
      },
    },
    orderBy: {
      displayName: 'asc',
    },
  });
}

/**
 * Get movies with YearTop picks and filtering
 * Uses cached YearTopMovieStats.totalPoints for efficient sorting
 * Supports virtual BEST_AND_WORST pickType for movies in both TOP_10 and WORST_3
 */
export async function getYearTopMovies(query: YearTopMovieQuery) {
  'use cache';
  cacheTag('year-tops');
  try {
    // Validate the query parameters
    const validatedQuery = yearTopMovieQuerySchema.parse(query);

    const { year, pickType, title, imdb, participants, page, limit } = validatedQuery;

    // Picks of an unpublished year must not leak (the Duales view reads picks directly).
    if (!(await isYearPublished(year))) {
      return {
        movies: [] as YearTopMovieWithPicks[],
        pagination: {
          page,
          limit,
          totalCount: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPrevPage: false,
        },
      };
    }

    const skip = (page - 1) * limit;

    // Parse participants filter - handle both array and string for backward compatibility
    const participantSlugs = Array.isArray(participants)
      ? participants.filter(Boolean)
      : participants
      ? participants
          .split(',')
          .map((slug) => slug.trim())
          .filter(Boolean)
      : [];

    const isSingleParticipant = participantSlugs.length === 1;
    const isBestAndWorst = pickType === 'BEST_AND_WORST';

    // Handle BEST_AND_WORST virtual pickType
    if (isBestAndWorst) {
      // Find movies that have picks in both TOP_10 and WORST_3 for this year
      const top10MovieIds = await prisma.yearTopPick.findMany({
        where: {
          year,
          pickType: YearTopPickType.TOP_10,
          ...(isSingleParticipant && {
            participant: {
              slug: participantSlugs[0],
            },
          }),
        },
        select: {
          movieId: true,
        },
        distinct: ['movieId'],
      });

      const worst3MovieIds = await prisma.yearTopPick.findMany({
        where: {
          year,
          pickType: YearTopPickType.WORST_3,
          ...(isSingleParticipant && {
            participant: {
              slug: participantSlugs[0],
            },
          }),
        },
        select: {
          movieId: true,
        },
        distinct: ['movieId'],
      });

      const top10Ids = new Set(top10MovieIds.map((p) => p.movieId));
      const worst3Ids = new Set(worst3MovieIds.map((p) => p.movieId));
      const dualMovieIds = Array.from(top10Ids).filter((id) => worst3Ids.has(id));

      if (dualMovieIds.length === 0) {
        return {
          movies: [],
          pagination: {
            page,
            limit,
            totalCount: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        };
      }

      // Build where clause for dual movies
      const movieWhereClause: Prisma.MovieWhereInput = {
        id: { in: dualMovieIds },
        ...(title && { AND: [titleSearchWhere(title)] }),
        ...(imdb && {
          imdbId: { contains: imdb, mode: 'insensitive' },
        }),
      };

      // Get total count
      const totalCount = await prisma.movie.count({
        where: movieWhereClause,
      });

      // Get paginated movies with picks from both types
      const movies = await prisma.movie.findMany({
        where: movieWhereClause,
        include: {
          yearTopPicks: {
            where: {
              year,
              pickType: {
                in: [YearTopPickType.TOP_10, YearTopPickType.WORST_3],
              },
              ...(isSingleParticipant && {
                participant: {
                  slug: participantSlugs[0],
                },
              }),
            },
            include: {
              participant: {
                include: {
                  user: {
                    select: {
                      image: true,
                      name: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: [
          { releaseDate: 'desc' },
          { title: 'asc' },
        ],
        skip,
        take: limit,
      });

      // Calculate points: if single participant, show their points; otherwise sum from both types
      const paginatedMovies = movies.map((movie) => {
        let totalPoints = 0;
        if (isSingleParticipant) {
          // Calculate individual participant's points
          totalPoints = movie.yearTopPicks.reduce((sum, pick) => {
            return sum + (pick.isTopPosition ? 2 : 1);
          }, 0);
        } else {
          // Sum points from both TOP_10 and WORST_3 stats
          const top10Stats = movie.yearTopPicks.filter(
            (p) => p.pickType === YearTopPickType.TOP_10
          );
          const worst3Stats = movie.yearTopPicks.filter(
            (p) => p.pickType === YearTopPickType.WORST_3
          );
          totalPoints =
            top10Stats.reduce((sum, pick) => sum + (pick.isTopPosition ? 2 : 1), 0) +
            worst3Stats.reduce((sum, pick) => sum + (pick.isTopPosition ? 2 : 1), 0);
        }

        return {
          ...movie,
          picks: movie.yearTopPicks,
          totalPoints,
        };
      }) as YearTopMovieWithPicks[];

      const totalPages = Math.ceil(totalCount / limit);
      const hasNextPage = page < totalPages;
      const hasPrevPage = page > 1;

      return {
        movies: paginatedMovies,
        pagination: {
          page,
          limit,
          totalCount,
          totalPages,
          hasNextPage,
          hasPrevPage,
        },
      };
    }

    // Regular pickType handling
    const actualPickType = pickType as YearTopPickType;

    // Build the where clause for movie filters
    const movieWhereClause: Prisma.MovieWhereInput = {
      ...(participantSlugs.length > 0 && {
        yearTopPicks: {
          some: {
            year,
            pickType: actualPickType,
            participant: {
              slug: {
                in: participantSlugs,
              },
            },
          },
        },
      }),
      ...(title && { AND: [titleSearchWhere(title)] }),
      ...(imdb && {
        imdbId: { contains: imdb, mode: 'insensitive' },
      }),
    };

    // Get total count for pagination - count movies that have stats for this year/pickType
    const totalCount = await prisma.yearTopMovieStats.count({
      where: {
        year,
        pickType: actualPickType,
        totalPoints: { gt: 0 },
        ...(Object.keys(movieWhereClause).length > 0 && {
          movie: movieWhereClause,
        }),
      },
    });

    // Get paginated movies - need to join with stats for sorting
    const statsWithMovies = await prisma.yearTopMovieStats.findMany({
      where: {
        year,
        pickType: actualPickType,
        totalPoints: { gt: 0 },
        ...(Object.keys(movieWhereClause).length > 0 && {
          movie: movieWhereClause,
        }),
      },
      include: {
        movie: {
          include: {
            yearTopPicks: {
              where: {
                year,
                pickType: actualPickType,
                ...(isSingleParticipant && {
                  participant: {
                    slug: participantSlugs[0],
                  },
                }),
              },
              include: {
                participant: {
                  include: {
                    user: {
                      select: {
                        image: true,
                        name: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: [
        { totalPoints: 'desc' },
        { movie: { title: 'asc' } },
      ],
      skip,
      take: limit,
    });

    // Map to expected format
    // If single participant, calculate their individual points instead of community totalPoints
    const paginatedMovies = statsWithMovies.map((stat) => {
      let points = stat.totalPoints;
      if (isSingleParticipant) {
        // Calculate individual participant's points (2 for top position, 1 otherwise)
        points = stat.movie.yearTopPicks.reduce((sum, pick) => {
          return sum + (pick.isTopPosition ? 2 : 1);
        }, 0);
      }

      return {
        ...stat.movie,
        picks: stat.movie.yearTopPicks,
        totalPoints: points,
      };
    }) as YearTopMovieWithPicks[];

    const totalPages = Math.ceil(totalCount / limit);
    const hasNextPage = page < totalPages;
    const hasPrevPage = page > 1;

    return {
      movies: paginatedMovies,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
        hasNextPage,
        hasPrevPage,
      },
    };
  } catch (error) {
    console.error('Error in getYearTopMovies:', error);
    throw error;
  }
}

/**
 * Get all YearTop stats for a specific movie across all years and pick types
 * Returns an array of stats grouped by year and pickType
 */
export async function getYearTopStatsForMovie(movieId: number) {
  const hiddenYears = (
    await prisma.yearTopSeason.findMany({
      where: { status: { not: 'PUBLISHED' } },
      select: { year: true },
    })
  ).map((s) => s.year);

  // Get all stats for this movie
  const stats = await prisma.yearTopMovieStats.findMany({
    where: {
      movieId,
      totalPoints: { gt: 0 },
      // Defence in depth: stats only exist after publish, but never show an unpublished year.
      year: { notIn: hiddenYears },
    },
    orderBy: [
      { year: 'desc' },
      { pickType: 'asc' },
    ],
  });

  if (stats.length === 0) {
    return [];
  }

  // Get all picks for this movie in one query, grouped by year and pickType
  const allPicks = await prisma.yearTopPick.findMany({
    where: {
      movieId,
      OR: stats.map((stat) => ({
        AND: [
          { year: stat.year },
          { pickType: stat.pickType },
        ],
      })),
    },
    include: {
      participant: {
        include: {
          user: {
            select: {
              image: true,
              name: true,
            },
          },
        },
      },
    },
    orderBy: {
      createdAt: 'desc',
    },
  });

  // Group picks by year and pickType
  const picksByYearAndType = allPicks.reduce(
    (acc, pick) => {
      const key = `${pick.year}-${pick.pickType}`;
      if (!acc[key]) {
        acc[key] = [];
      }
      acc[key].push(pick);
      return acc;
    },
    {} as Record<string, typeof allPicks>
  );

  // Map stats to include picks
  return stats.map((stat) => {
    const key = `${stat.year}-${stat.pickType}`;
    const picks = picksByYearAndType[key] || [];

    return {
      year: stat.year,
      pickType: stat.pickType,
      totalPoints: stat.totalPoints,
      picksCount: picks.length,
      picks,
    };
  });
}
