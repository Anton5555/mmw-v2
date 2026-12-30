'use server';

import { hasMamTitleMatch } from '@/lib/api/mam';
import { getUserWatchPrefs } from '@/lib/api/watch-availability';
import { requireUser } from '@/lib/auth-guards';
import { catalogParams } from '@/lib/catalog-filters';
import { AppError, serverAction } from '@/lib/errors';
import { hasMovieFilters, NO_MOVIE_FILTERS } from '@/lib/movie-filters';
import { readMamWords } from '@/lib/movie-text-search/mam-words';
import { loadSearchLists, readMovieFilters, readSearchText } from '@/lib/movie-text-search/server';

const FAILED = 'No se pudo buscar. Probá con los filtros.';

async function isTitle(text: string) {
  try {
    return await hasMamTitleMatch(text);
  } catch (error) {
    // The name only: a database error can quote the text.
    console.error(
      '[mam-search] title check failed:',
      error instanceof Error ? error.name : 'unknown'
    );
    throw new AppError(FAILED);
  }
}

/**
 * Reads a text of the MAM search box as a description, unless a MAM movie has it
 * in its title: then `params` is `null` and nothing is sent anywhere. The text is
 * never logged or stored.
 */
export async function searchMamAction(input: string) {
  return serverAction({ name: 'searchMam', fallback: FAILED }, async () => {
    const session = await requireUser();
    const text = readSearchText(input);
    if (await isTitle(text)) return { params: null };

    const lists = await loadSearchLists();
    const words = readMamWords(text, lists.participants);
    const filters = words.text
      ? await readMovieFilters(session.user.id, words.text, lists)
      : NO_MOVIE_FILTERS;
    // "En mis servicios" means nothing to a member who picked none.
    const myServices =
      words.myServices &&
      ((await getUserWatchPrefs(session.user.id))?.providerIds.length ?? 0) > 0;

    if (
      !hasMovieFilters(filters) &&
      words.participants.length === 0 &&
      !words.hideSeen &&
      !myServices
    ) {
      throw new AppError('No entendimos la búsqueda. Probá con los filtros.');
    }
    return {
      params: {
        title: '',
        imdb: '',
        participants: words.participants,
        ...catalogParams(filters),
        page: null,
        // Left as they are unless the text asks for them.
        ...(words.hideSeen && { ocultarVistas: true }),
        ...(myServices && { disponible: 'servicios' as const }),
      },
    };
  });
}
