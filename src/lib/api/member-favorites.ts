import { cacheLife, cacheTag } from 'next/cache';
import type { MovieCardData } from '@/lib/api/movies';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { FAVORITE_LIMITS } from '@/lib/favorites';
import type { MemberFavoriteList, Prisma } from '@generated/prisma/client';

// A member's all-time favourites: a ranked podium and "Casi entran". Every
// write takes the session user's id and touches only that member's rows.

const movieSelect = {
  id: true,
  title: true,
  originalTitle: true,
  originalLanguage: true,
  releaseDate: true,
  posterUrl: true,
  imdbId: true,
  tmdbId: true,
} as const;

const byRank = [{ position: 'asc' }, { id: 'asc' }] as const;

const notFavorite = () => new AppError('Esa película no está en tus favoritas');

type Row = { id: number; movieId: number; list: MemberFavoriteList };

/** Runs one change with the member's row locked, so concurrent saves wait and limits hold. */
async function changeFavorites(
  userId: string,
  change: (tx: Prisma.TransactionClient, rows: Row[]) => Promise<void>
) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR NO KEY UPDATE`;
    const rows = await tx.memberFavorite.findMany({
      where: { userId },
      orderBy: [...byRank],
      select: { id: true, movieId: true, list: true },
    });
    await change(tx, rows);
  });
}

/** Writes `list` and positions 1..n in the given order. */
async function renumber(
  tx: Prisma.TransactionClient,
  list: MemberFavoriteList,
  ids: number[]
) {
  for (const [index, id] of ids.entries()) {
    await tx.memberFavorite.update({ where: { id }, data: { list, position: index + 1 } });
  }
}

const idsIn = (rows: Row[], list: MemberFavoriteList, except: number) =>
  rows.filter((row) => row.list === list && row.movieId !== except).map((row) => row.id);

/**
 * Puts a movie at a spot (1-based, clamped) of a list: add, reorder or move
 * between lists. A full podium sends its last movie to the top of "Casi entran";
 * when that list has no room either, nothing changes.
 */
export async function placeFavorite({
  userId,
  movieId,
  list,
  position,
}: {
  userId: string;
  movieId: number;
  list: MemberFavoriteList;
  position: number;
}): Promise<void> {
  await changeFavorites(userId, async (tx, rows) => {
    const existing = rows.find((row) => row.movieId === movieId);
    const target = idsIn(rows, list, movieId);
    const otherList = list === 'PODIUM' ? 'RUNNER_UP' : 'PODIUM';
    const other = idsIn(rows, otherList, movieId);

    const overflows = existing?.list !== list && target.length >= FAVORITE_LIMITS[list];
    if (overflows && list === 'RUNNER_UP') {
      throw new AppError('“Casi entran” ya tiene 5 películas');
    }
    // `other` no longer counts the movie itself, so a runner-up moving up leaves a spot.
    if (overflows && other.length >= FAVORITE_LIMITS.RUNNER_UP) {
      throw new AppError(
        'El podio y “Casi entran” están completos: quitá una película primero'
      );
    }

    const { id } =
      existing ??
      (await tx.memberFavorite.create({
        data: { userId, movieId, list, position: target.length + 1 },
        select: { id: true },
      }));
    const at = Math.min(position, FAVORITE_LIMITS[list], target.length + 1) - 1;
    target.splice(at, 0, id);
    if (overflows) other.unshift(...target.splice(FAVORITE_LIMITS[list]));

    await renumber(tx, list, target);
    await renumber(tx, otherList, other);
  });
}

export async function removeFavorite({
  userId,
  movieId,
}: {
  userId: string;
  movieId: number;
}): Promise<void> {
  await changeFavorites(userId, async (tx, rows) => {
    const found = rows.find((row) => row.movieId === movieId);
    if (!found) throw notFavorite();

    await tx.memberFavorite.delete({ where: { id: found.id } });
    await renumber(tx, found.list, idsIn(rows, found.list, movieId));
  });
}

/** Only a podium movie takes a note. */
export async function setFavoriteNote({
  userId,
  movieId,
  note,
}: {
  userId: string;
  movieId: number;
  note: string | null;
}): Promise<void> {
  await changeFavorites(userId, async (tx, rows) => {
    const found = rows.find((row) => row.movieId === movieId);
    if (!found) throw notFavorite();
    if (found.list !== 'PODIUM') {
      throw new AppError('Solo las películas del podio llevan nota');
    }

    await tx.memberFavorite.update({ where: { id: found.id }, data: { note } });
  });
}

type FavoriteMovie = {
  movieId: number;
  title: string;
  posterUrl: string;
  /** Has MAM picks, so its page is the MAM one. */
  inMam: boolean;
};

export type MemberFavorites = {
  podium: (FavoriteMovie & { note: string | null })[];
  runnersUp: FavoriteMovie[];
};

/** What any signed-in member sees. The note of a runner-up is never in it. */
export async function getMemberFavorites(userId: string): Promise<MemberFavorites> {
  'use cache';
  cacheTag(`favorites:${userId}`, 'mam');
  cacheLife('hours');

  const rows = await prisma.memberFavorite.findMany({
    where: { userId },
    orderBy: [...byRank],
    select: {
      list: true,
      note: true,
      movie: {
        select: {
          id: true,
          title: true,
          posterUrl: true,
          _count: { select: { mamPicks: true } },
        },
      },
    },
  });

  const card = ({ movie }: (typeof rows)[number]): FavoriteMovie => ({
    movieId: movie.id,
    title: movie.title,
    posterUrl: movie.posterUrl,
    inMam: movie._count.mamPicks > 0,
  });

  return {
    podium: rows
      .filter((row) => row.list === 'PODIUM')
      .map((row) => ({ ...card(row), note: row.note })),
    runnersUp: rows.filter((row) => row.list === 'RUNNER_UP').map(card),
  };
}

export type MyFavorite = MovieCardData & { note: string | null };

export type MyFavorites = { podium: MyFavorite[]; runnersUp: MyFavorite[] };

/** The signed-in member's own lists, uncached, for the editor. */
export async function getMyFavorites(userId: string): Promise<MyFavorites> {
  const rows = await prisma.memberFavorite.findMany({
    where: { userId },
    orderBy: [...byRank],
    select: { list: true, note: true, movie: { select: movieSelect } },
  });
  const inList = (list: MemberFavoriteList) =>
    rows.filter((row) => row.list === list).map((row) => ({ ...row.movie, note: row.note }));

  return { podium: inList('PODIUM'), runnersUp: inList('RUNNER_UP') };
}
