'use server';

import {
  findMovieByImdbId,
  searchInternalMoviesByName,
} from '@/lib/api/movies';
import {
  IMDB_ID_REGEX,
  searchNominationsQuerySchema,
} from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

/**
 * DB-only suggestions for the nomination typeahead.
 * Never hits TMDB — importing by IMDb ID stays on Enter via lookupMovieAction.
 */
export async function searchNominationsAction(rawQuery: string) {
  return serverAction(
    {
      name: 'searchNominationsAction',
      fallback: 'Error al buscar la película',
    },
    async () => {
      await requireUser();

      const { query } = searchNominationsQuerySchema.parse({ query: rawQuery });

      if (IMDB_ID_REGEX.test(query)) {
        const movie = await findMovieByImdbId(query);
        return { movies: movie ? [movie] : [] };
      }

      return { movies: await searchInternalMoviesByName(query, 8) };
    }
  );
}
