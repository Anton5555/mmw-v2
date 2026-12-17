'use server';

import { z } from 'zod';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import {
  getListMovieDetailData,
  getMamMovieDetailData,
  getYearTopMovieDetailData,
} from '@/lib/api/movie-detail';
import { getMoviePrimaryHref } from '@/lib/api/movie-search';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export type MovieSheetKind = 'list' | 'mam' | 'year-top' | 'imdb-lta';

const sheetInputSchema = z.object({
  movieId: z.number().int().positive().max(2_147_483_647), // INT4 max
  kind: z.enum(['list', 'mam', 'year-top', 'imdb-lta']),
  listId: z.string().regex(/^\d+$/).optional(),
});

async function loadMovieSheetData(
  movieId: number,
  kind: MovieSheetKind,
  listId?: string
) {
  const session = await requireUser();

  const parsed = sheetInputSchema.safeParse({ movieId, kind, listId });
  if (!parsed.success) return null;
  const input = parsed.data;

  const [contextData, seenIds] = await Promise.all([
    input.kind === 'list'
      ? getListMovieDetailData(input.movieId, input.listId)
      : input.kind === 'year-top' || input.kind === 'imdb-lta'
        ? getYearTopMovieDetailData(input.movieId)
        : getMamMovieDetailData(input.movieId),
    getSeenMovieIds(session.user.id),
  ]);
  let data = contextData;

  // The page context does not contain this movie (e.g. opened from the global
  // search on /calendar): load it through the any-movie loader and point
  // "Abrir página completa" at the movie's own home.
  let fullPageHref: string | undefined;
  const outsideContext =
    input.kind === 'mam'
      ? !data
      : input.kind === 'list'
        ? !data || !('selectedList' in data) || !data.selectedList
        : false;
  if (
    outsideContext &&
    (input.kind === 'mam' || (input.kind === 'list' && input.listId))
  ) {
    if (!data) data = await getYearTopMovieDetailData(input.movieId);
    if (data)
      fullPageHref = (await getMoviePrimaryHref(input.movieId)) ?? undefined;
  }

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
    fullPageHref,
  };
}

export async function getMovieSheetDataAction(
  movieId: number,
  kind: MovieSheetKind,
  listId?: string
) {
  return serverAction(
    {
      name: 'getMovieSheetDataAction',
      fallback: 'No se pudo cargar la película',
    },
    async () => ({ data: await loadMovieSheetData(movieId, kind, listId) })
  );
}

export type MovieSheetData = NonNullable<
  Awaited<ReturnType<typeof loadMovieSheetData>>
>;
