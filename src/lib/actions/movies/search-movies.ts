'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import {
  getMoviePrimaryHref,
  searchMovies,
  type MovieSearchResult,
} from '@/lib/api/movie-search';

const queryInputSchema = z.string().trim().min(2).max(100);

export type SearchMoviesResult =
  | { ok: true; results: MovieSearchResult[] }
  | { ok: false; error: string };

/** Global movie search (Ctrl+K). Any signed-in member; database only, never TMDB. */
export async function searchMoviesAction(
  raw: string
): Promise<SearchMoviesResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return { ok: false, error: 'No autorizado' };

  const parsed = queryInputSchema.safeParse(raw);
  // Too short (or too long) is not an error: the palette just shows its hint.
  if (!parsed.success) return { ok: true, results: [] };

  try {
    return { ok: true, results: await searchMovies(parsed.data) };
  } catch (error) {
    console.error('searchMoviesAction failed', error);
    return { ok: false, error: 'No se pudo buscar. Probá de nuevo.' };
  }
}

/** Page that owns a movie (Ctrl+Enter in the palette). Null when unknown. */
export async function getMoviePrimaryHrefAction(
  movieId: number
): Promise<{ ok: true; href: string | null } | { ok: false; error: string }> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return { ok: false, error: 'No autorizado' };

  const parsed = z.number().int().positive().max(2_147_483_647).safeParse(movieId);
  if (!parsed.success) return { ok: true, href: null };

  try {
    return { ok: true, href: await getMoviePrimaryHref(parsed.data) };
  } catch (error) {
    console.error('getMoviePrimaryHrefAction failed', error);
    return { ok: false, error: 'No se pudo abrir la página.' };
  }
}
