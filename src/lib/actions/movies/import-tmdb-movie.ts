'use server';

import { importMovieByTmdbId } from '@/lib/api/movies';
import { tmdbIdSchema } from '@/lib/validations/movies';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function importTmdbMovieAction(rawTmdbId: number) {
  return serverAction(
    {
      name: 'importTmdbMovieAction',
      fallback: 'No pudimos importar la película. Probá de nuevo.',
    },
    async () => {
      await requireUser();

      const parsed = tmdbIdSchema.safeParse(rawTmdbId);
      if (!parsed.success) {
        throw new AppError('Película inválida.');
      }

      // importMovieByTmdbId reports its own failures (and logs the unexpected ones).
      const result = await importMovieByTmdbId(parsed.data);
      if (!result.ok) {
        throw new AppError(result.error);
      }
      return { movie: result.movie };
    }
  );
}
