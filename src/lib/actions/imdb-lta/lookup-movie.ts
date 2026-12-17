'use server';

import { lookupMovie } from '@/lib/api/imdb-lta';
import { lookupMovieQuerySchema } from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function lookupMovieAction(rawQuery: string) {
  return serverAction(
    { name: 'lookupMovieAction', fallback: 'Error al buscar la película' },
    async () => {
      await requireUser();

      const { query } = lookupMovieQuerySchema.parse({ query: rawQuery });
      return lookupMovie(query);
    }
  );
}
