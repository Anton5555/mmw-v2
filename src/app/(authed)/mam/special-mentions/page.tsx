import { Suspense } from 'react';
import { getMamCountriesWithMovieCounts, getMamParticipants } from '@/lib/api/mam';
import { getAllGenres, getAllDirectors } from '@/lib/api/movies';
import { loadMamMoviesSearchParams } from '@/lib/searchParams';
import { countryOptions } from '@/lib/movie-filters';
import { getCatalogFilters } from '@/lib/api/catalog-filters';
import { MamMovieFilters } from '@/components/mam-movie-filters';
import { MamSkeletonGrid } from '@/components/mam-skeleton-grid';
import { SpecialMentionsGrid } from './_components/special-mentions-grid';
import { MamMovieGridWrapper } from '@/components/mam-movie-grid-wrapper';
import { requireSession } from '@/lib/require-session';

interface SpecialMentionsPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function SpecialMentionsPage({
  searchParams,
}: SpecialMentionsPageProps) {
  await requireSession();

  // Load and validate search parameters using nuqs
  const params = await loadMamMoviesSearchParams(searchParams);

  // Fetch static data (participants list, genres, directors)
  const [participantsList, genresList, directorsList, countriesList] = await Promise.all([
    getMamParticipants(),
    getAllGenres(),
    getAllDirectors(),
    getMamCountriesWithMovieCounts(),
  ]);

  const { filters, themes } = await getCatalogFilters(params, { directors: directorsList });

  // Create a stable key for Suspense based on search params
  const suspenseKey = JSON.stringify({
    title: params.title,
    imdb: params.imdb,
    participants: params.participants,
    filters,
    page: params.page,
    limit: params.limit,
  });

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto px-4 pb-8 pt-6">
        {/* Header */}
        <header className="mb-8 pt-4 md:pt-8">
          <h1 className="text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl md:text-5xl">
            Menciones especiales
          </h1>
          <p className="mt-2 max-w-2xl text-pretty text-zinc-400">
            Selecciones de los participantes que merecen un reconocimiento
            aparte.
          </p>
        </header>

        {/* Filters */}
        <MamMovieFilters
          participants={participantsList}
          genres={genresList}
          directors={directorsList}
          countries={countryOptions([
            ...countriesList.map((c) => c.code),
            ...filters.countries,
          ])}
          accepted={filters}
          themes={themes}
        />

        {/* Movie Grid with client-side loading state and Suspense */}
        <MamMovieGridWrapper initialParams={params}>
          <Suspense key={suspenseKey} fallback={<MamSkeletonGrid />}>
            <SpecialMentionsGrid searchParams={params} filters={filters} />
          </Suspense>
        </MamMovieGridWrapper>
      </div>
    </div>
  );
}
