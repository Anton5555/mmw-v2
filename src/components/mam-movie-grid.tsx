import { getMamMovies } from '@/lib/api/mam';
import { MamMovieCard } from '@/components/mam-movie-card';
import { MamPagination } from '@/components/mam-pagination';
import { Film } from 'lucide-react';
import { getCurrentSession } from '@/lib/get-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import { MamRandomMovieButton } from '@/components/mam/mam-random-movie-button';
import { MamDescriptionButton } from '@/components/mam/description-search';
import { isModelConfigured } from '@/lib/movie-text-search/model';
import type { MovieFilters } from '@/lib/movie-filters';
import { redirect } from 'next/navigation';
import type { inferParserType } from 'nuqs/server';
import { mamMoviesSearchParams, serializeMam } from '@/lib/searchParams';
import {
  SelectableCard,
  SeenSelectionButton,
  SeenSelectionProvider,
} from '@/components/movie/seen-selection';

interface MovieGridProps {
  searchParams: inferParserType<typeof mamMoviesSearchParams>;
  /** Cleaned and sorted: they are part of the cache key. */
  filters: MovieFilters;
  /** The member's country and services; read by the page, never inside the cached query. */
  watchPrefs: { country: string; providerIds: number[] } | null;
}

/** The server does not know the column count; 9 covers the widest first row. */
const EAGER_POSTERS = 9;

export async function MamMovieGrid({
  searchParams,
  filters,
  watchPrefs,
}: MovieGridProps) {
  // Convert arrays to comma-separated strings for API
  const participantsString =
    searchParams.participants.length > 0
      ? searchParams.participants.join(',')
      : undefined;
  const session = await getCurrentSession();
  const seenIds = session?.user
    ? await getSeenMovieIds(session.user.id)
    : [];
  const seenSet = new Set(seenIds);

  const { movies, pagination } = await getMamMovies({
    title: searchParams.title || undefined,
    imdb: searchParams.imdb || undefined,
    participants: participantsString,
    filters,
    watch:
      searchParams.disponible && watchPrefs
        ? { ...watchPrefs, scope: searchParams.disponible }
        : undefined,
    page: searchParams.page,
    limit: searchParams.limit,
    excludeMovieIds: searchParams.ocultarVistas ? seenIds : undefined,
  });

  // Past the last page, as after marking all of it with "Ocultar las que vi".
  if (
    movies.length === 0 &&
    pagination.totalCount > 0 &&
    searchParams.page > pagination.totalPages
  ) {
    redirect(
      serializeMam('/mam', { ...searchParams, page: pagination.totalPages })
    );
  }

  if (movies.length === 0) {
    return (
      <div className="text-center py-12">
        <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
        <h2 className="text-lg font-semibold mb-2">
          No se encontraron películas
        </h2>
        <p className="text-muted-foreground">
          Intenta ajustar tus criterios de búsqueda
        </p>
        {searchParams.title.trim() && (
          <MamDescriptionButton
            text={searchParams.title.trim()}
            showPrivacyNote={isModelConfigured()}
          />
        )}
      </div>
    );
  }

  return (
    <SeenSelectionProvider
      movies={movies.map((movie) => ({
        id: movie.id,
        seen: seenSet.has(movie.id),
      }))}
    >
      {/* Results Count & Random Pick */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm tabular-nums text-muted-foreground">
          <span className="text-zinc-200">{movies.length}</span> de{' '}
          {pagination.totalCount} películas
        </p>
        <div className="ml-auto flex gap-2">
          <SeenSelectionButton />
          <MamRandomMovieButton movies={movies} />
        </div>
      </div>

      {/* Movie Grid */}
      <div className="isolate grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-5">
        {movies.map((movie, index) => (
          <SelectableCard
            key={movie.id}
            movieId={movie.id}
            title={
              movie.originalLanguage === 'es'
                ? movie.originalTitle
                : movie.title
            }
          >
            <MamMovieCard
              movie={movie}
              rank={movie.rank}
              seen={seenSet.has(movie.id)}
              eager={index < EAGER_POSTERS}
            />
          </SelectableCard>
        ))}
      </div>

      {/* Pagination */}
      <MamPagination
        currentPage={pagination.page}
        totalPages={pagination.totalPages}
        hasPrevPage={pagination.hasPrevPage}
        hasNextPage={pagination.hasNextPage}
      />
    </SeenSelectionProvider>
  );
}
