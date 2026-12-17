'use server';

import { z } from 'zod';
import { getMoviePrimaryHref, searchMovies } from '@/lib/api/movie-search';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

const queryInputSchema = z.string().trim().min(2).max(100);

/** Global movie search (Ctrl+K). Any signed-in member; database only, never TMDB. */
export async function searchMoviesAction(raw: string) {
  return serverAction(
    {
      name: 'searchMoviesAction',
      fallback: 'No se pudo buscar. Probá de nuevo.',
    },
    async () => {
      await requireUser();

      const parsed = queryInputSchema.safeParse(raw);
      // Too short (or too long) is not an error: the palette just shows its hint.
      if (!parsed.success) return { results: [] };

      return { results: await searchMovies(parsed.data) };
    }
  );
}

/** Page that owns a movie (Ctrl+Enter in the palette). Null when unknown. */
export async function getMoviePrimaryHrefAction(movieId: number) {
  return serverAction(
    {
      name: 'getMoviePrimaryHrefAction',
      fallback: 'No se pudo abrir la página.',
    },
    async () => {
      await requireUser();

      const parsed = z
        .number()
        .int()
        .positive()
        .max(2_147_483_647)
        .safeParse(movieId);
      if (!parsed.success) return { href: null };

      return { href: await getMoviePrimaryHref(parsed.data) };
    }
  );
}
