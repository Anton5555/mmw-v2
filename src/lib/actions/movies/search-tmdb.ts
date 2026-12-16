'use server';

import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
import { searchTmdbMovies, type TmdbSearchResult } from '@/lib/api/movies';
import { tmdbSearchQuerySchema } from '@/lib/validations/movies';

export type SearchTmdbResult =
  | { ok: true; results: TmdbSearchResult[] }
  | { ok: false; error: string };

export async function searchTmdbMoviesAction(
  rawQuery: string
): Promise<SearchTmdbResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return { ok: false, error: 'No autorizado' };
  }

  const parsed = tmdbSearchQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return { ok: false, error: 'Escribí al menos 3 letras.' };
  }

  const results = await searchTmdbMovies(parsed.data);
  if (!results) {
    return {
      ok: false,
      error: 'No pudimos buscar en TMDB. Probá de nuevo o pegá el ID de IMDb.',
    };
  }
  return { ok: true, results };
}
