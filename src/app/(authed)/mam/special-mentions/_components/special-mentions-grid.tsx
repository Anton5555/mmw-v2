import { getSpecialMentions } from '@/lib/api/mam';
import { MamMovieCard } from '@/components/mam-movie-card';
import { MamPagination } from '@/components/mam-pagination';
import { Film } from 'lucide-react';
import { getCurrentSession } from '@/lib/get-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import type { MovieFilters } from '@/lib/movie-filters';
import {
  SelectableCard,
  SeenSelectionButton,
  SeenSelectionProvider,
} from '@/components/movie/seen-selection';

interface SpecialMentionsGridProps {
  searchParams: {
    title: string;
    imdb: string;
    participants: string[];
    page: number;
    limit: number;
  };
  /** Cleaned and sorted: they are part of the cache key. */
  filters: MovieFilters;
}

export async function SpecialMentionsGrid({
  searchParams,
  filters,
}: SpecialMentionsGridProps) {
  // Convert arrays to comma-separated strings for API
  const participantsString =
    searchParams.participants.length > 0
      ? searchParams.participants.join(',')
      : undefined;
  const session = await getCurrentSession();
  const seenSet = new Set(
    session?.user ? await getSeenMovieIds(session.user.id) : []
  );

  const { movies, pagination } = await getSpecialMentions({
    title: searchParams.title || undefined,
    imdb: searchParams.imdb || undefined,
    participants: participantsString,
    filters,
    page: searchParams.page,
    limit: searchParams.limit,
  });

  if (movies.length === 0) {
    return (
      <div className="text-center py-12">
        <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
        <h2 className="text-lg font-semibold mb-2">
          No se encontraron menciones especiales
        </h2>
        <p className="text-muted-foreground">
          Intenta ajustar tus criterios de búsqueda
        </p>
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
      {/* Results Count */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          Mostrando {movies.length} de {pagination.totalCount} menciones
          especiales
        </p>
        <SeenSelectionButton />
      </div>

      {/* Movie Grid */}
      <div className="isolate grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-5">
        {movies.map((movie) => (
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
