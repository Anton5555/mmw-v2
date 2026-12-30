'use server';

import { requireUser } from '@/lib/auth-guards';
import { AppError, serverAction } from '@/lib/errors';
import { hasMovieFilters } from '@/lib/movie-filters';
import { loadSearchLists, readMovieFilters, readSearchText } from '@/lib/movie-text-search/server';
import { queVeoParams } from '@/lib/que-veo-filters';

/** The ¿Qué veo hoy? filters that a member's words ask for. The text is never logged or stored. */
export async function searchQueVeoAction(input: string) {
  return serverAction(
    { name: 'searchQueVeo', fallback: 'No se pudo buscar. Probá con los filtros.' },
    async () => {
      const session = await requireUser();
      const text = readSearchText(input);
      const filters = await readMovieFilters(session.user.id, text, await loadSearchLists());
      if (!hasMovieFilters(filters)) {
        throw new AppError('No entendimos la búsqueda. Probá con los filtros.');
      }
      return { params: queVeoParams(filters) };
    }
  );
}
