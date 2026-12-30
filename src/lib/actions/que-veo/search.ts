'use server';

import { requireUser } from '@/lib/auth-guards';
import { AppError, serverAction } from '@/lib/errors';
import { hasMovieFilters } from '@/lib/movie-filters';
import { loadSearchLists, readMovieFilters, readSearchText } from '@/lib/movie-text-search/server';
import { queVeoParams } from '@/lib/que-veo-filters';
import { serializeQueVeo } from '@/lib/searchParams';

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
      const params = queVeoParams(filters);
      // `href` is for Ctrl+K, which shows all services.
      return { params, href: serializeQueVeo('/que-veo', { ...params, disponible: 'pais' }) };
    }
  );
}
