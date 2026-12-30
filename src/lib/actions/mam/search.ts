'use server';

import { hasMamTitleMatch } from '@/lib/api/mam';
import { getUserWatchPrefs } from '@/lib/api/watch-availability';
import { requireUser } from '@/lib/auth-guards';
import { catalogParams } from '@/lib/catalog-filters';
import { AppError, serverAction } from '@/lib/errors';
import { hasMovieFilters } from '@/lib/movie-filters';
import { readSearchText } from '@/lib/movie-text-search/server';
import {
  checkTitle,
  NOT_UNDERSTOOD,
  readDescription,
  SEARCH_FAILED,
} from '@/lib/movie-text-search/title-box';

/**
 * Reads a text of the MAM search box as a description, unless a MAM movie has it
 * in its title: then `params` is `null` and nothing is sent anywhere. The text is
 * never logged or stored.
 */
export async function searchMamAction(input: string) {
  return serverAction({ name: 'searchMam', fallback: SEARCH_FAILED }, async () => {
    const session = await requireUser();
    const text = readSearchText(input);
    if (await checkTitle('mam-search', () => hasMamTitleMatch(text))) return { params: null };

    const { words, filters } = await readDescription(session.user.id, text);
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
      throw new AppError(NOT_UNDERSTOOD);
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
