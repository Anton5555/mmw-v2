import { Suspense } from 'react';
import { getMamCountriesWithMovieCounts, getUserMamPicks } from '@/lib/api/mam';
import { loadMamMoviesSearchParams, serializeMam } from '@/lib/searchParams';
import { countryOptions, hasMovieFilters } from '@/lib/movie-filters';
import { getCatalogFilters } from '@/lib/api/catalog-filters';
import { getAllGenres, getAllDirectors } from '@/lib/api/movies';
import { MamMovieCard } from '@/components/mam-movie-card';
import { MamMovieFilters } from '@/components/mam-movie-filters';
import { Film } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentSession } from '@/lib/get-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import {
  SelectableCard,
  SeenSelectionButton,
  SeenSelectionProvider,
} from '@/components/movie/seen-selection';
import {
  FiltersSkeleton,
  LoadingStatus,
  ResultsSkeleton,
} from '@/components/shared/page-skeletons';

interface MyListPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default function MyListPage({ searchParams }: MyListPageProps) {
  return (
    <div className="container mx-auto px-4 pb-8 pt-4">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Mi Lista</h1>
        <p className="text-muted-foreground">
          Tus películas seleccionadas para Míralas Antes de Morir.
        </p>
      </div>

      <Suspense
        fallback={
          <LoadingStatus>
            <FiltersSkeleton className="mb-8" />
            <ResultsSkeleton />
          </LoadingStatus>
        }
      >
        <MyListPageContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function MyListPageContent({ searchParams }: MyListPageProps) {
  // Get current user session
  const session = await getCurrentSession();

  if (!session?.user) {
    return redirect('/api/auth/clear-session');
  }

  const userId = session.user.id;

  // Load and validate search parameters
  const params = await loadMamMoviesSearchParams(searchParams);
  const { title, imdb, page, limit } = params;

  // Fetch genres, directors and countries: the directors also check the URL
  const [genresList, directorsList, countriesList, seenIds] = await Promise.all([
    getAllGenres(),
    getAllDirectors(),
    getMamCountriesWithMovieCounts(),
    getSeenMovieIds(userId),
  ]);
  const { filters, themes } = await getCatalogFilters(params, { directors: directorsList });
  const moviesData = await getUserMamPicks(userId, { title, imdb, filters, page, limit });
  const seenSet = new Set(seenIds);

  const { movies, pagination } = moviesData;
  const isNarrowed = Boolean(title || imdb) || hasMovieFilters(filters);

  return (
    <>
      {/* Filters */}
      <div className="mb-8">
        <MamMovieFilters
          participants={[]}
          genres={genresList}
          directors={directorsList}
          countries={countryOptions([
            ...countriesList.map((c) => c.code),
            ...filters.countries,
          ])}
          accepted={filters}
          themes={themes}
        />
      </div>

      <SeenSelectionProvider
        movies={movies.map((movie) => ({
          id: movie.id,
          seen: seenSet.has(movie.id),
        }))}
      >
        {/* Results Count */}
        {movies.length > 0 && (
          <div className="mb-6 flex items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm">
              Mostrando {movies.length} de {pagination.totalCount} películas
            </p>
            <SeenSelectionButton />
          </div>
        )}

        {/* Movie Grid */}
        {movies.length === 0 ? (
          <div className="text-center py-12">
            <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">
              {isNarrowed ? 'No se encontraron películas' : 'No tienes películas en tu lista'}
            </h3>
            <p className="text-muted-foreground">
              {isNarrowed
                ? 'Intenta ajustar tus criterios de búsqueda'
                : 'Las películas que selecciones aparecerán aquí con tus reseñas.'}
            </p>
          </div>
        ) : (
          <div className="isolate grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-4">
            {movies.map((movie) => {
              // Extract user's pick data (should only be one pick per movie for user's list)
              const userPick = movie.picks[0]
                ? {
                    review: movie.picks[0].review,
                    score: movie.picks[0].score,
                  }
                : undefined;

              return (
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
                    userPick={userPick}
                    showReview={true}
                    seen={seenSet.has(movie.id)}
                  />
                </SelectableCard>
              );
            })}
          </div>
        )}
        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-2">
            {pagination.hasPrevPage && (
              <Link
                href={serializeMam('/mam/my-list', { ...params, page: page - 1 })}
                className="px-3 py-2 text-sm border rounded-md hover:bg-accent transition-colors"
              >
                Anterior
              </Link>
            )}

            <span className="px-3 py-2 text-sm">
              Página {pagination.page} de {pagination.totalPages}
            </span>

            {pagination.hasNextPage && (
              <Link
                href={serializeMam('/mam/my-list', { ...params, page: page + 1 })}
                className="px-3 py-2 text-sm border rounded-md hover:bg-accent transition-colors"
              >
                Siguiente
              </Link>
            )}
          </div>
        )}
      </SeenSelectionProvider>
    </>
  );
}
