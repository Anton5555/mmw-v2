import { Suspense } from 'react';
import {
  getMamParticipants,
  getUserMamParticipant,
  getMamCountriesWithMovieCounts,
} from '@/lib/api/mam';
import { getAllGenres, getAllDirectors } from '@/lib/api/movies';
import { countryOptions } from '@/lib/movie-filters';
import { isModelConfigured } from '@/lib/movie-text-search/model';
import { getCatalogFilters } from '@/lib/api/catalog-filters';
import { loadMamMoviesSearchParams } from '@/lib/searchParams';
import { MamMovieFilters } from '@/components/mam-movie-filters';
import { MamMovieGrid } from '@/components/mam-movie-grid';
import { MamMovieGridWrapper } from '@/components/mam-movie-grid-wrapper';
import {
  SectionNav,
  SectionNavLink,
  sectionNavItemClassName,
} from '@/components/shared/section-nav';
import { ParticipantNav } from '@/components/mam/participant-nav';
import { Award, Film } from 'lucide-react';
import { requireSession } from '@/lib/require-session';
import { getUserWatchPrefs } from '@/lib/api/watch-availability';
import {
  FiltersSkeleton,
  LoadingStatus,
  ResultsSkeleton,
  SectionNavSkeleton,
} from '@/components/shared/page-skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { getSeenProgress } from '@/lib/api/movie-seen';
import { MamSeenProgress } from '@/components/movie/seen-progress';
import { SeenFilterSwitch } from '@/components/movie/seen-filter-switch';

interface MamPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

// The results row is h-9, taller on touch screens (the random pick button).
const RESULTS_ROW = 'h-9 pointer-coarse:h-11';

export default function MamPage({ searchParams }: MamPageProps) {
  return (
    <div className="min-h-svh">
      <div className="container mx-auto px-4 pb-8 pt-6">
        {/* Header: Identity & Navigation */}
        <header className="mb-8 flex flex-col gap-6 pt-4 md:pt-8 xl:flex-row xl:items-end xl:justify-between">
          <div className="space-y-2">
            <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">
              Míralas Antes de Morir
            </h1>
            <p className="max-w-xl text-pretty text-muted-foreground">
              Las películas que hay que ver antes de morir.
            </p>
            {/* Keeps the height when there is only the one-line hint. */}
            <div className="min-h-[52px]">
              <Suspense
                fallback={
                  <Skeleton aria-hidden="true" className="h-[52px] w-full max-w-xs" />
                }
              >
                <MamProgress />
              </Suspense>
            </div>
          </div>

          <Suspense fallback={<SectionNavSkeleton />}>
            <MamSectionNav />
          </Suspense>
        </header>

        <Suspense
          fallback={
            <LoadingStatus>
              <FiltersSkeleton />
              <Skeleton className="mb-4 h-6 w-44 pointer-coarse:h-10" />
              <ResultsSkeleton countClassName={RESULTS_ROW} />
            </LoadingStatus>
          }
        >
          <MamPageContent searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function MamProgress() {
  const session = await requireSession();
  const seenProgress = await getSeenProgress(session.user.id);

  return (
    seenProgress && (
      <MamSeenProgress top={seenProgress.mamTop} all={seenProgress.mam} />
    )
  );
}

/** One grouped control instead of three competing buttons. */
async function MamSectionNav() {
  const session = await requireSession();
  const [participantsList, userParticipant] = await Promise.all([
    getMamParticipants(),
    getUserMamParticipant(session.user.id),
  ]);

  const hasUserPicks = userParticipant && userParticipant._count.picks > 0;

  return (
    <SectionNav aria-label="Secciones de MAM" items={hasUserPicks ? 3 : 2}>
      <ParticipantNav
        participants={participantsList}
        className={sectionNavItemClassName}
      />
      <SectionNavLink href="/mam/special-mentions">
        <Award className="text-muted-foreground" />
        <span>Menciones</span>
      </SectionNavLink>
      {hasUserPicks && (
        <SectionNavLink href="/mam/my-list">
          <Film className="text-muted-foreground" />
          <span>Mi lista</span>
        </SectionNavLink>
      )}
    </SectionNav>
  );
}

async function MamPageContent({ searchParams }: MamPageProps) {
  // Load and validate search parameters using nuqs
  const params = await loadMamMoviesSearchParams(searchParams);

  // Get current user session
  const session = await requireSession();

  // Fetch static data (participants list, genres, directors, countries, and user info) - these don't depend on search params
  const [
    participantsList,
    genresList,
    directorsList,
    countriesList,
    watchPrefs,
  ] = await Promise.all([
    getMamParticipants(),
    getAllGenres(),
    getAllDirectors(),
    getMamCountriesWithMovieCounts(),
    getUserWatchPrefs(session.user.id),
  ]);

  const { filters, themes } = await getCatalogFilters(params, { directors: directorsList });

  // Create a stable key for Suspense based on search params
  const suspenseKey = JSON.stringify({
    title: params.title,
    imdb: params.imdb,
    participants: params.participants,
    filters,
    disponible: params.disponible,
    page: params.page,
    limit: params.limit,
    ocultarVistas: params.ocultarVistas,
  });

  return (
    <>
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
        watchCountry={watchPrefs?.country ?? null}
        hasServices={(watchPrefs?.providerIds.length ?? 0) > 0}
        descriptionSearch
        showPrivacyNote={isModelConfigured()}
      />

      <div className="mb-4">
        <SeenFilterSwitch />
      </div>

      {/* Movie Grid with client-side loading state and Suspense */}
      <MamMovieGridWrapper initialParams={params}>
        <Suspense
          key={suspenseKey}
          fallback={
            <LoadingStatus>
              <ResultsSkeleton countClassName={RESULTS_ROW} />
            </LoadingStatus>
          }
        >
          <MamMovieGrid
            searchParams={params}
            filters={filters}
            watchPrefs={watchPrefs}
          />
        </Suspense>
      </MamMovieGridWrapper>
    </>
  );
}
