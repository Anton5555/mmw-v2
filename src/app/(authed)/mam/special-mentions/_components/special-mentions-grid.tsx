import { getSpecialMentions } from '@/lib/api/mam';
import { MamMovieCard } from '@/components/mam-movie-card';
import { MamPagination } from '@/components/mam-pagination';
import { Film } from 'lucide-react';
import { getCurrentSession } from '@/lib/get-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';

interface SpecialMentionsGridProps {
  searchParams: {
    title: string;
    imdb: string;
    participants: string[];
    genre: string[];
    director: string[];
    page: number;
    limit: number;
  };
}

export async function SpecialMentionsGrid({
  searchParams,
}: SpecialMentionsGridProps) {
  // Convert arrays to comma-separated strings for API
  const participantsString =
    searchParams.participants.length > 0
      ? searchParams.participants.join(',')
      : undefined;
  const genreString =
    searchParams.genre.length > 0
      ? searchParams.genre.join(',')
      : undefined;
  const directorString =
    searchParams.director.length > 0
      ? searchParams.director.join(',')
      : undefined;

  const session = await getCurrentSession();
  const seenSet = new Set(
    session?.user ? await getSeenMovieIds(session.user.id) : []
  );

  const { movies, pagination } = await getSpecialMentions({
    title: searchParams.title || undefined,
    imdb: searchParams.imdb || undefined,
    participants: participantsString,
    genre: genreString,
    director: directorString,
    page: searchParams.page,
    limit: searchParams.limit,
  });

  if (movies.length === 0) {
    return (
      <div className="text-center py-12">
        <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
        <h3 className="text-lg font-semibold mb-2">
          No se encontraron menciones especiales
        </h3>
        <p className="text-muted-foreground">
          Intenta ajustar tus criterios de búsqueda
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Results Count */}
      <div className="mb-6">
        <p className="text-muted-foreground text-sm">
          Mostrando {movies.length} de {pagination.totalCount} menciones
          especiales
        </p>
      </div>

      {/* Movie Grid */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-5">
        {movies.map((movie) => (
          <MamMovieCard
            key={movie.id}
            movie={movie}
            rank={movie.rank}
            seen={seenSet.has(movie.id)}
          />
        ))}
      </div>

      {/* Pagination */}
      <MamPagination
        currentPage={pagination.page}
        totalPages={pagination.totalPages}
        hasPrevPage={pagination.hasPrevPage}
        hasNextPage={pagination.hasNextPage}
      />
    </>
  );
}
