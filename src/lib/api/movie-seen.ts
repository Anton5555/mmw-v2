import { cacheLife, cacheTag } from 'next/cache';
import { prisma } from '@/lib/db';

// Seen marks are private: other members only ever see counts. Nothing in this
// file returns another member's movie ids. `getSeenMovieIds` is for the
// signed-in user's own id, passed by the caller from the session.

const TOP_MAM_RANK = 100;

const mamTopMovie = { mamTotalPicks: { gt: 0 }, mamRank: { lte: TOP_MAM_RANK } };
const mamMovie = { mamTotalPicks: { gt: 0 } };

/** Ids of the movies the given user marked as seen. Only call with the session user's id. */
export async function getSeenMovieIds(userId: string): Promise<number[]> {
  'use cache';
  cacheTag(`seen:${userId}`);
  cacheLife('days');
  const rows = await prisma.movieSeen.findMany({
    where: { userId },
    select: { movieId: true },
  });
  return rows.map((r) => r.movieId);
}

/**
 * Movies the member counts as seen on ¿Qué veo hoy?: marked "La vi" or rated in
 * IMDB LTA. Only call with the session user's id. Rating a movie invalidates
 * `seen:<userId>` (see `submitRatingAction`).
 */
export async function getSeenOrRatedMovieIds(userId: string): Promise<number[]> {
  'use cache';
  cacheTag(`seen:${userId}`);
  cacheLife('days');
  const [seen, rated] = await Promise.all([
    prisma.movieSeen.findMany({ where: { userId }, select: { movieId: true } }),
    prisma.imdbLtaRating.findMany({ where: { userId }, select: { movieId: true } }),
  ]);
  return [...new Set([...seen, ...rated].map((r) => r.movieId))];
}

/**
 * Counts only (safe to show on another member's profile). `mamTop` uses the
 * real number of movies with `mamRank <= 100`; ties can make it more than 100.
 */
export async function getSeenProgress(userId: string): Promise<{
  mamTop: { seen: number; total: number };
  mam: { seen: number; total: number };
  all: number;
}> {
  'use cache';
  // Nothing calls updateTag on 'mam' today: MAM counts follow cacheLife('hours').
  cacheTag(`seen:${userId}`, 'mam');
  cacheLife('hours');
  const [topSeen, topTotal, mamSeen, mamTotal, all] = await Promise.all([
    prisma.movieSeen.count({ where: { userId, movie: mamTopMovie } }),
    prisma.movie.count({ where: mamTopMovie }),
    prisma.movieSeen.count({ where: { userId, movie: mamMovie } }),
    prisma.movie.count({ where: mamMovie }),
    prisma.movieSeen.count({ where: { userId } }),
  ]);
  return {
    mamTop: { seen: topSeen, total: topTotal },
    mam: { seen: mamSeen, total: mamTotal },
    all,
  };
}

/** How many movies of a list the user saw (any list status). */
export async function getListSeenProgress(
  userId: string,
  listId: number
): Promise<{ seen: number; total: number }> {
  'use cache';
  // Nothing calls updateTag on `list:<id>` today: list totals are refreshed by
  // revalidatePath('/lists/<id>') in the list actions.
  cacheTag(`seen:${userId}`, `list:${listId}`);
  cacheLife('hours');
  const [seen, total] = await Promise.all([
    prisma.movieSeen.count({
      where: { userId, movie: { MovieList: { some: { listId } } } },
    }),
    prisma.movieList.count({ where: { listId } }),
  ]);
  return { seen, total };
}
