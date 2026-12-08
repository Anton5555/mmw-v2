import {
  getListForMovie,
  getListMovieById,
  getListsContainingMovie,
} from '@/lib/api/lists';
import { getMamMovieById } from '@/lib/api/mam';
import { getYearTopStatsForMovie } from '@/lib/api/year-top';
import { getMovieById, getMovieDetails } from '@/lib/tmdb';
import { getWatchProvidersForCurrentUser } from '@/lib/api/watch-providers';

async function getDirectorAndGenre(imdbId: string | null | undefined) {
  if (!imdbId) return { director: undefined, genre: undefined };

  const tmdbMovie = await getMovieById(imdbId);
  if (!tmdbMovie?.id) return { director: undefined, genre: undefined };

  const details = await getMovieDetails(tmdbMovie.id);
  return { director: details?.director, genre: details?.genre };
}

async function withExtras<T extends { imdbId?: string | null }>(
  movie: T,
  movieId: number
) {
  const [yearTopSummary, lists, tmdb, watchProviders] = await Promise.all([
    getYearTopStatsForMovie(movieId),
    getListsContainingMovie(movieId),
    getDirectorAndGenre(movie.imdbId),
    getWatchProvidersForCurrentUser(movieId),
  ]);

  return { movie, yearTopSummary, lists, watchProviders, ...tmdb };
}

/** Movie detail data for `/lists/movie/[movieId]?listId=`. */
export async function getListMovieDetailData(
  movieId: number,
  listIdParam?: string
) {
  const movie = await getListMovieById(movieId);
  if (!movie) return null;

  const data = await withExtras(movie, movieId);
  const { lists } = data;

  // With ?listId the breadcrumb list is loaded directly (it may be open or
  // closed, which `lists` leaves out); without it, the first published list.
  const requestedId = listIdParam ? parseInt(listIdParam) : null;
  const selectedList = listIdParam
    ? Number.isInteger(requestedId) &&
      requestedId! > 0 &&
      requestedId! <= 2_147_483_647 // INT4 max: a larger id makes Prisma throw
      ? await getListForMovie({ listId: requestedId!, movieId })
      : null
    : (lists[0] ?? null);

  const otherLists = lists.filter((l) => l.id !== selectedList?.id);

  return { ...data, selectedList, otherLists };
}

/** Movie detail data for `/mam/movie/[movieId]` (requires at least one pick). */
export async function getMamMovieDetailData(movieId: number) {
  const movie = await getMamMovieById(movieId);
  if (!movie || !movie.picks || movie.picks.length === 0) return null;

  const data = await withExtras(movie, movieId);
  return { ...data, otherLists: data.lists };
}

/** Movie detail data for `/year-tops/movie/[movieId]` and `/imdb-lta/movie/[movieId]` (any movie). */
export async function getYearTopMovieDetailData(movieId: number) {
  const movie = await getMamMovieById(movieId);
  if (!movie) return null;

  const data = await withExtras(movie, movieId);
  return { ...data, otherLists: data.lists };
}
