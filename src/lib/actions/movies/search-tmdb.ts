'use server';

import { searchTmdbMovies } from '@/lib/api/movies';
import { tmdbSearchQuerySchema } from '@/lib/validations/movies';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function searchTmdbMoviesAction(rawQuery: string) {
  return serverAction(
    {
      name: 'searchTmdbMoviesAction',
      fallback:
        'No pudimos buscar en TMDB. Probá de nuevo o pegá el ID de IMDb.',
    },
    async () => {
      await requireUser();

      const parsed = tmdbSearchQuerySchema.safeParse(rawQuery);
      if (!parsed.success) {
        throw new AppError('Escribí al menos 3 letras.');
      }

      const results = await searchTmdbMovies(parsed.data);
      if (!results) {
        throw new AppError(
          'No pudimos buscar en TMDB. Probá de nuevo o pegá el ID de IMDb.'
        );
      }
      return { results };
    }
  );
}
