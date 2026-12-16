import { Suspense } from 'react';
import { getListById, getListMovieIds } from '@/lib/api/lists';
import { isListOpenAnnounced } from '@/lib/api/list-notifications';
import { getCurrentSession } from '@/lib/get-session';
import { ListCollabPanel } from '@/components/list-collab-panel';
import { getAllGenres, getAllDirectors, getAllCountries } from '@/lib/api/movies';
import { ListMovieGrid } from '@/components/list-movie-grid';
import { ListMovieGridWrapper } from '@/components/list-movie-grid-wrapper';
import { ListMovieFilters } from '@/components/list-movie-filters';
import { ListBreadcrumbUpdater } from '@/components/list-breadcrumb-updater';
import { getSeenMovieIds, getListSeenProgress } from '@/lib/api/movie-seen';
import { ListSeenProgress } from '@/components/movie/seen-progress';
import { SeenFilterSwitch } from '@/components/movie/seen-filter-switch';
import { parseAsBoolean } from 'nuqs/server';
import { GlassButton } from '@/components/ui/glass-button';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { parseAsString, parseAsArrayOf } from 'nuqs/server';

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function ListPage({ params, searchParams }: PageProps) {
  const listId = parseInt((await params).id);

  const list = await getListById({ id: listId });

  if (!list) {
    notFound();
  }

  const session = await getCurrentSession();
  const viewer = session?.user
    ? { userId: session.user.id, role: session.user.role }
    : null;
  const isCollaborative = list.status !== 'PUBLISHED';
  const collab =
    isCollaborative && viewer
      ? {
          list: { status: list.status, ownerId: list.ownerId },
          viewer,
        }
      : undefined;
  const movieIds = collab ? await getListMovieIds(listId) : [];
  // Only admins see "Reenviar anuncio", and only while the list is open.
  const announced =
    list.status === 'OPEN' && viewer?.role === 'admin'
      ? await isListOpenAnnounced(listId)
      : true;

  // Parse search params
  const resolvedSearchParams = await searchParams;
  const title = parseAsString.withDefault('').parseServerSide(
    resolvedSearchParams.title
  );
  const genre = parseAsArrayOf(parseAsString)
    .withDefault([])
    .parseServerSide(resolvedSearchParams.genre);
  const director = parseAsArrayOf(parseAsString)
    .withDefault([])
    .parseServerSide(resolvedSearchParams.director);
  const country = parseAsArrayOf(parseAsString)
    .withDefault([])
    .parseServerSide(resolvedSearchParams.country);

  const hideSeen = parseAsBoolean
    .withDefault(false)
    .parseServerSide(resolvedSearchParams.ocultarVistas);

  // Fetch genres, directors and countries, plus the member's own seen marks
  const [genresList, directorsList, countriesList, seenIds, seenProgress] =
    await Promise.all([
      getAllGenres(),
      getAllDirectors(),
      getAllCountries(),
      viewer ? getSeenMovieIds(viewer.userId) : [],
      viewer ? getListSeenProgress(viewer.userId, listId) : null,
    ]);

  // Create a stable key for Suspense based on search params
  const suspenseKey = JSON.stringify({
    title,
    genre,
    director,
    country,
    hideSeen,
  });

  return (
    <div className="min-h-svh bg-background text-white">
      <ListBreadcrumbUpdater listName={list.name} />

      {/* Hero Section */}
      {/* -mt-11 tucks the hero under the breadcrumb trail */}
      <section className="relative -mt-11 flex min-h-[60svh] w-full flex-col justify-end overflow-hidden md:min-h-[70svh]">
        <Image
          src={list.imgUrl}
          alt={list.name}
          fill
          priority
          className="object-cover object-top transition-transform duration-300 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105"
        />

        {/* Top fade so the breadcrumb trail reads over the image */}
        <div className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-background/90 to-transparent" />
        {/* Cinematic Gradient Overlays */}
        <div className="absolute inset-0 bg-linear-to-t from-background via-background/40 to-transparent" />
        <div className="absolute inset-0 bg-linear-to-r from-background via-transparent to-transparent opacity-60" />

        {/* Content Overlay */}
        <div className="relative flex flex-col justify-end pb-8 pt-28 sm:pb-12">
          <div className="container mx-auto px-4">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-3xl space-y-4">
                <div className="space-y-1">
                  <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl xl:text-6xl">
                    {list.name}
                  </h1>
                  <p className="text-base text-zinc-400">
                    por <span className="text-white">{list.createdBy}</span>
                  </p>
                </div>

                <p className="max-w-2xl text-base leading-relaxed text-zinc-300">
                  {list.description}
                </p>

                {seenProgress && seenProgress.total > 0 && (
                  <ListSeenProgress {...seenProgress} />
                )}
              </div>

              {/* Letterboxd Button Styled as Glassmorphism (open lists may not have a URL yet) */}
              {list.letterboxdUrl ? (
                <GlassButton
                  href={list.letterboxdUrl}
                  target="_blank"
                  className="group"
                >
                  Ver en Letterboxd
                  <Image
                    src="https://a.ltrbxd.com/logos/letterboxd-mac-icon.png"
                    alt="Letterboxd"
                    width={32}
                    height={32}
                    className="h-6 w-6 brightness-110 grayscale transition-[filter] group-hover:grayscale-0"
                  />
                </GlassButton>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Movie Grid Section */}
      <section className="container relative z-10 mx-auto -mt-8 px-4 pb-20">
        {collab && viewer && (
          <ListCollabPanel
            list={{
              id: list.id,
              status: list.status,
              ownerId: list.ownerId,
              ownerName: list.owner?.name ?? null,
            }}
            viewer={viewer}
            movieIds={movieIds}
            announced={announced}
          />
        )}

        {/* Filters */}
        <ListMovieFilters
          genres={genresList}
          directors={directorsList}
          countries={countriesList}
        />

        <div className="mb-4">
          <SeenFilterSwitch />
        </div>

        {/* Movie Grid with client-side loading state and Suspense */}
        <ListMovieGridWrapper
          initialParams={{
            title,
            genre,
            director,
            country,
          }}
        >
          <Suspense
            key={suspenseKey}
            fallback={
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-4">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[2/3] bg-zinc-800/50 rounded-lg animate-pulse"
                  />
                ))}
              </div>
            }
          >
            <ListMovieGrid
              listId={listId}
              collab={collab}
              title={title || undefined}
              genre={genre.length > 0 ? genre.join(',') : undefined}
              director={director.length > 0 ? director.join(',') : undefined}
              country={country.length > 0 ? country.join(',') : undefined}
              seenIds={seenIds}
              hideSeen={hideSeen}
            />
          </Suspense>
        </ListMovieGridWrapper>
      </section>
    </div>
  );
}
