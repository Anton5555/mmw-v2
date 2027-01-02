import { getYearTopMovies } from '@/lib/api/year-top';
import { YearTopMovieCard } from '@/components/year-top-movie-card';
import { YearTopPagination } from '@/components/year-top-pagination';
import { Film } from 'lucide-react';
import { YearTopPickType } from '@generated/prisma/client';
import { requireSession } from '@/lib/require-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import {
  SelectableCard,
  SeenSelectionButton,
  SeenSelectionProvider,
} from '@/components/movie/seen-selection';

interface YearTopMovieGridProps {
  searchParams: {
    year: number;
    pickType: string;
    title: string;
    imdb: string;
    participants: string[];
    page: number;
    limit: number;
  };
}

export async function YearTopMovieGrid({ searchParams }: YearTopMovieGridProps) {
  const session = await requireSession();

  // Convert participants array to comma-separated string for API
  const participantsString =
    searchParams.participants.length > 0
      ? searchParams.participants.join(',')
      : undefined;

  // Validate pickType - can be enum value or 'BEST_AND_WORST' string
  const pickType = searchParams.pickType;
  const isValidEnum = Object.values(YearTopPickType).includes(pickType as YearTopPickType);
  const isValidVirtual = pickType === 'BEST_AND_WORST';
  
  if (!isValidEnum && !isValidVirtual) {
    return (
      <div className="text-center py-12">
        <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
        <h2 className="text-lg font-semibold mb-2">Tipo de lista inválido</h2>
      </div>
    );
  }

  // The member's seen marks are read apart: the movie query is cached for all.
  const [{ movies, pagination }, seenIds] = await Promise.all([
    getYearTopMovies({
      year: searchParams.year,
      pickType: pickType as YearTopPickType | 'BEST_AND_WORST',
      title: searchParams.title || undefined,
      imdb: searchParams.imdb || undefined,
      participants: participantsString,
      page: searchParams.page,
      limit: searchParams.limit,
    }),
    getSeenMovieIds(session.user.id),
  ]);
  const seenSet = new Set(seenIds);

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
      </div>
    );
  }

  // Validate picks exist for all movies before rendering
  const validMovies = movies.filter(movie => {
    return movie.picks && Array.isArray(movie.picks);
  });
  
  return (
    <SeenSelectionProvider
      movies={validMovies.map((movie) => ({
        id: movie.id,
        seen: seenSet.has(movie.id),
      }))}
    >
      {/* Results Count */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          Mostrando {validMovies.length} de {pagination.totalCount} películas
        </p>
        <SeenSelectionButton />
      </div>

      {/* Movie Grid */}
      <div className="isolate grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-5">
        {validMovies.map((movie) => (
          <div key={movie.id} className="h-full">
            <SelectableCard
              movieId={movie.id}
              title={
                movie.originalLanguage === 'es'
                  ? movie.originalTitle
                  : movie.title
              }
            >
              <YearTopMovieCard
                movie={movie}
                totalPoints={movie.totalPoints}
                pickType={pickType as YearTopPickType | 'BEST_AND_WORST'}
                seen={seenSet.has(movie.id)}
              />
            </SelectableCard>
          </div>
        ))}
      </div>

      {/* Pagination */}
      <YearTopPagination
        currentPage={pagination.page}
        totalPages={pagination.totalPages}
        hasPrevPage={pagination.hasPrevPage}
        hasNextPage={pagination.hasNextPage}
      />
    </SeenSelectionProvider>
  );
}
