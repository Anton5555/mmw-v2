import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Tv } from 'lucide-react';
import { getCurrentSession } from '@/lib/get-session';
import { loadQueVeoSearchParams, serializeQueVeo } from '@/lib/searchParams';
import {
  cleanQueVeoFilters,
  countryLabel,
  DECADE_OPTIONS,
  GENRE_LABELS,
  hasQueVeoFilters,
  LENGTH_OPTIONS,
  queVeoParams,
} from '@/lib/que-veo-filters';
import { isModelConfigured } from '@/lib/que-veo-search/model';
import { themeLabel } from '@/lib/que-veo-search/themes';
import {
  getAllGenres,
  getDirectorNamesByFilms,
  getMovieCountryCodes,
  getMovieKeywords,
} from '@/lib/api/movies';
import { getSeenOrRatedMovieIds } from '@/lib/api/movie-seen';
import { getQueVeoMovies, getUserWatchPrefs } from '@/lib/api/watch-availability';
import { watchCountryName } from '@/lib/watch-countries';
import { LoadingStatus } from '@/components/shared/page-skeletons';
import { MamSkeletonGrid } from '@/components/mam-skeleton-grid';
import { Skeleton } from '@/components/ui/skeleton';
import { QueVeoCard } from './_components/que-veo-card';
import { RandomPickButton } from './_components/random-pick-button';
import { ShowMoreButton } from './_components/show-more-button';
import { OpenProfileButton } from './_components/open-profile-button';
import { ShowSeenSwitch } from './_components/show-seen-switch';
import { QueVeoFilterBar } from './_components/que-veo-filters';
import { QueVeoSearch } from './_components/que-veo-search';

interface QueVeoPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default function QueVeoPage({ searchParams }: QueVeoPageProps) {
  return (
    <div className="min-h-svh">
      <div className="container mx-auto px-4 pt-6">
        <h1 className="text-balance pt-4 text-3xl sm:text-4xl md:pt-8 md:text-5xl">
          ¿Qué veo hoy?
        </h1>
      </div>

      <Suspense
        fallback={
          <LoadingStatus className="container mx-auto px-4 pb-8">
            <div className="mb-8 mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-xl text-pretty text-muted-foreground">
                Películas del top MAM, de las listas y de IMDB LTA que podés ver en{' '}
                <Skeleton className="inline-block h-4 w-24 align-middle" />.
              </div>
              <Skeleton className="h-9 shrink-0 pointer-coarse:h-11 sm:w-36" />
            </div>
            <Skeleton className="mb-6 h-16 w-full max-w-xl pointer-coarse:h-[4.5rem]" />
            <Skeleton className="mb-4 h-6 w-48 pointer-coarse:h-10" />
            <Skeleton className="mb-8 h-9 w-full max-w-md pointer-coarse:h-11" />
            <Skeleton className="mb-4 h-5 w-40" />
            <MamSkeletonGrid />
          </LoadingStatus>
        }
      >
        <QueVeoContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Section({
  title,
  total,
  children,
}: {
  title: string;
  total: number;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-4">
        <h2 className="text-sm font-medium text-zinc-400">
          {title} <span className="tabular-nums">({total})</span>
        </h2>
        <div className="h-px flex-1 bg-white/10" />
      </div>
      {children}
    </section>
  );
}

/** "Ver más" pages are cumulative, so cap how far a hand-edited URL can reach. */
const MAX_PAGE = 20;
const clampPage = (page: number) => Math.min(Math.max(page, 1), MAX_PAGE);

/** The server does not know the column count; 9 covers the widest first row. */
const EAGER_POSTERS = 9;

const GRID =
  'grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-5';

async function QueVeoContent({ searchParams }: QueVeoPageProps) {
  const session = await getCurrentSession();
  if (!session?.user) redirect('/');

  const [params, prefs, genres, countryCodes] = await Promise.all([
    loadQueVeoSearchParams(searchParams),
    getUserWatchPrefs(session.user.id),
    getAllGenres(),
    getMovieCountryCodes(),
  ]);

  // The long lists are read only to check a URL that uses them.
  const [directors, keywords] = await Promise.all([
    params.director ? getDirectorNamesByFilms() : [],
    params.tema.length > 0 ? getMovieKeywords() : [],
  ]);
  const filters = cleanQueVeoFilters(params, {
    countries: countryCodes,
    directors,
    keywords,
  });
  const activeParams = queVeoParams(filters);
  const hasFilters = hasQueVeoFilters(filters);
  const genreOptions = genres
    .flatMap(({ name }) => {
      const label = GENRE_LABELS[name];
      return label ? [{ value: name, label }] : [];
    })
    .toSorted((a, b) => a.label.localeCompare(b.label, 'es'));
  const countryOptions = countryCodes
    .map((code) => ({ value: code, label: countryLabel(code) }))
    .toSorted((a, b) => a.label.localeCompare(b.label, 'es'));

  const hasServices = prefs.providerIds.length > 0;
  // No `disponible` means "my services" (which is the whole country when none are picked).
  const scope = params.disponible ?? 'servicios';
  const byServices = scope === 'servicios' && hasServices;
  const countryName = watchCountryName(prefs.country);

  // Seen = marked "La vi" or rated in IMDB LTA. Read here, never inside 'use cache'.
  const seenIds = params.mostrarVistas ? [] : await getSeenOrRatedMovieIds(session.user.id);

  const { mam, lists, lta } = await getQueVeoMovies({
    country: prefs.country,
    providerIds: prefs.providerIds,
    scope,
    mamPage: clampPage(params.pagina),
    listsPage: clampPage(params.paginaListas),
    ltaPage: clampPage(params.paginaLta),
    excludeMovieIds: seenIds,
    filters,
  });

  const allIds = [...mam.movies, ...lists.movies, ...lta.movies].map((movie) => movie.id);
  const firstSection = [mam, lists, lta].find((section) => section.movies.length > 0);

  return (
    <div>
      <div className="container mx-auto px-4 pb-8">
        <div className="mb-8 mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <p className="max-w-xl text-pretty text-muted-foreground">
            Películas del top MAM, de las listas y de IMDB LTA que podés ver en {countryName}
            {byServices ? ', en tus servicios' : ''}.
          </p>
          <RandomPickButton movieIds={allIds} />
        </div>

        {!hasServices && (
          <div className="mb-8 flex flex-wrap items-center gap-3 rounded-sm border border-border bg-card p-4">
            <Tv className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <p className="flex-1 text-sm text-muted-foreground">
              Elegí tus servicios en tu perfil para ver solo lo que tenés.
            </p>
            <OpenProfileButton user={session.user} />
          </div>
        )}

        {hasServices && scope === 'pais' && (
          <p className="mb-8 text-sm text-muted-foreground">
            Mostrando todos los servicios.{' '}
            <Link
              href={serializeQueVeo('/que-veo', activeParams)}
              className="text-yellow-500 hover:text-yellow-400"
            >
              Ver solo mis servicios
            </Link>
          </p>
        )}

        <div className="mb-6">
          <QueVeoSearch showPrivacyNote={isModelConfigured()} />
        </div>

        <div className="mb-4">
          <ShowSeenSwitch />
        </div>

        <div className="mb-8">
          <QueVeoFilterBar
            genres={genreOptions}
            countries={countryOptions}
            decades={DECADE_OPTIONS}
            lengths={LENGTH_OPTIONS}
            themes={filters.themes.map((value) => ({ value, label: themeLabel(value) }))}
            director={filters.director}
            yearFrom={filters.yearFrom}
            yearTo={filters.yearTo}
            minMinutes={filters.minMinutes}
            maxMinutes={filters.maxMinutes}
          />
        </div>

        {mam.total === 0 && lists.total === 0 && lta.total === 0 ? (
          <div className="py-12 text-center">
            <p className="text-muted-foreground">
              {hasFilters ? (
                'No hay nada con estos filtros.'
              ) : (
                <>
                  No encontramos nada disponible en {countryName}
                  {byServices ? ' con tus servicios' : ''}.
                  {byServices && ' Probá con todos los servicios.'}
                </>
              )}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
              {hasFilters && (
                <Link
                  href={serializeQueVeo('/que-veo', {
                    disponible: params.disponible,
                    mostrarVistas: params.mostrarVistas,
                  })}
                  className="text-yellow-500 hover:text-yellow-400"
                >
                  Quitar filtros
                </Link>
              )}
              {byServices && (
                <Link
                  href={serializeQueVeo('/que-veo', { ...activeParams, disponible: 'pais' })}
                  className="text-yellow-500 hover:text-yellow-400"
                >
                  Ver todos los servicios
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-12">
            {mam.total > 0 && (
              <Section title="Del top MAM" total={mam.total}>
                <div className={GRID}>
                  {mam.movies.map((movie, index) => (
                    <QueVeoCard
                      key={movie.id}
                      movie={movie}
                      eager={firstSection === mam && index < EAGER_POSTERS}
                    />
                  ))}
                </div>
                {mam.movies.length < mam.total && clampPage(params.pagina) < MAX_PAGE && (
                  <ShowMoreButton param="pagina" page={clampPage(params.pagina)} />
                )}
              </Section>
            )}
            {lists.total > 0 && (
              <Section title="De las listas" total={lists.total}>
                <div className={GRID}>
                  {lists.movies.map((movie, index) => (
                    <QueVeoCard
                      key={movie.id}
                      movie={movie}
                      eager={firstSection === lists && index < EAGER_POSTERS}
                    />
                  ))}
                </div>
                {lists.movies.length < lists.total && clampPage(params.paginaListas) < MAX_PAGE && (
                  <ShowMoreButton param="paginaListas" page={clampPage(params.paginaListas)} />
                )}
              </Section>
            )}
            {lta.total > 0 && (
              <Section title="De IMDB LTA" total={lta.total}>
                <div className={GRID}>
                  {lta.movies.map((movie, index) => (
                    <QueVeoCard
                      key={movie.id}
                      movie={movie}
                      eager={firstSection === lta && index < EAGER_POSTERS}
                    />
                  ))}
                </div>
                {lta.movies.length < lta.total && clampPage(params.paginaLta) < MAX_PAGE && (
                  <ShowMoreButton param="paginaLta" page={clampPage(params.paginaLta)} />
                )}
              </Section>
            )}
          </div>
        )}

        <p className="mt-12 text-xs text-zinc-500">Datos de disponibilidad: JustWatch.</p>
      </div>
    </div>
  );
}
