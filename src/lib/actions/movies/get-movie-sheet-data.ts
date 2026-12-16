'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import {
  getListMovieDetailData,
  getMamMovieDetailData,
  getYearTopMovieDetailData,
} from '@/lib/api/movie-detail';

export type MovieSheetKind = 'list' | 'mam' | 'year-top' | 'imdb-lta';

const sheetInputSchema = z.object({
  movieId: z.number().int().positive().max(2_147_483_647), // INT4 max
  kind: z.enum(['list', 'mam', 'year-top', 'imdb-lta']),
  listId: z.string().optional(),
});

export async function getMovieSheetDataAction(
  movieId: number,
  kind: MovieSheetKind,
  listId?: string
) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    throw new Error('No autorizado');
  }

  const parsed = sheetInputSchema.safeParse({ movieId, kind, listId });
  if (!parsed.success) return null;
  const input = parsed.data;

  const [data, seenIds] = await Promise.all([
    input.kind === 'list'
      ? getListMovieDetailData(input.movieId, input.listId)
      : input.kind === 'year-top' || input.kind === 'imdb-lta'
        ? getYearTopMovieDetailData(input.movieId)
        : getMamMovieDetailData(input.movieId),
    getSeenMovieIds(session.user.id),
  ]);

  if (!data) return null;

  const { movie, otherLists, yearTopSummary, director, genre, watchProviders } =
    data;
  return {
    movie,
    rank: movie.rank,
    otherLists,
    yearTopSummary,
    director,
    genre,
    watchProviders,
    seen: seenIds.includes(movie.id),
  };
}

export type MovieSheetData = NonNullable<
  Awaited<ReturnType<typeof getMovieSheetDataAction>>
>;
