'use server';

import { z } from 'zod';
import { getListById, hasListTitleMatch } from '@/lib/api/lists';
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

const listIdSchema = z.number().int().positive();

/**
 * Reads a text of a list's search box as a description, unless a movie of the
 * list has it in its title: then `params` is `null` and nothing is sent anywhere.
 * Nothing about the list is sent either way, and the text is never logged or stored.
 */
export async function searchListAction(listId: number, input: string) {
  return serverAction({ name: 'searchList', fallback: SEARCH_FAILED }, async () => {
    const session = await requireUser();
    const id = listIdSchema.parse(listId);
    const text = readSearchText(input);
    if (!(await getListById({ id }))) throw new AppError('Lista no encontrada');
    if (await checkTitle('list-search', () => hasListTitleMatch(id, text))) {
      return { params: null };
    }

    // Lists have no participant or availability filter: those words are dropped.
    const { words, filters } = await readDescription(session.user.id, text);
    if (!hasMovieFilters(filters) && !words.hideSeen) throw new AppError(NOT_UNDERSTOOD);
    return {
      params: {
        title: '',
        ...catalogParams(filters),
        // Left as it is unless the text asks for it.
        ...(words.hideSeen && { ocultarVistas: true }),
      },
    };
  });
}
