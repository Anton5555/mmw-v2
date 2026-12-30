import { AppError } from '@/lib/errors';
import { NO_MOVIE_FILTERS } from '@/lib/movie-filters';
import { readMamWords } from './mam-words';
import { loadSearchLists, readMovieFilters } from './server';

/** What the actions of the title boxes share (MAM and lists). */

export const SEARCH_FAILED = 'No se pudo buscar. Probá con los filtros.';
export const NOT_UNDERSTOOD = 'No entendimos la búsqueda. Probá con los filtros.';

/** Runs a title check. A failure logs the error name only. */
export async function checkTitle(tag: string, check: () => Promise<boolean>) {
  try {
    return await check();
  } catch (error) {
    // The name only: a database error can quote the text.
    console.error(
      `[${tag}] title check failed:`,
      error instanceof Error ? error.name : 'unknown'
    );
    throw new AppError(SEARCH_FAILED);
  }
}

/** A text that no title has: the words of the page's own controls, then the movie filters. */
export async function readDescription(userId: string, text: string) {
  const lists = await loadSearchLists();
  const words = readMamWords(text, lists.participants);
  const filters = words.text
    ? await readMovieFilters(userId, words.text, lists)
    : NO_MOVIE_FILTERS;
  return { words, filters };
}
