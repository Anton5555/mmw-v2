import { Suspense } from 'react';
import {
  DetailSkeleton,
  PageSkeleton,
  ResultsSkeleton,
} from '@/components/shared/page-skeletons';
import { getMamMovies } from '@/lib/api/mam';
import { getMamParticipantBySlug } from '@/lib/api/mam';
import { loadMamMoviesSearchParams } from '@/lib/searchParams';
import { MamMovieCard } from '@/components/mam-movie-card';
import { Film } from 'lucide-react';
import { BreadcrumbLabel } from '@/components/breadcrumb-label';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/require-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import {
  SelectableCard,
  SeenSelectionButton,
  SeenSelectionProvider,
} from '@/components/movie/seen-selection';
import { memberHref } from '@/lib/users/member-href';
import { getInitials } from '@/lib/utils/initials';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

interface ParticipantPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

// The session (seen marks) and searchParams are request-time data, so the
// content renders inside Suspense (Cache Components).
export default function ParticipantPage(props: ParticipantPageProps) {
  return (
    <Suspense
      fallback={
        <PageSkeleton className="container mx-auto px-4 pb-8 pt-6">
          <DetailSkeleton
            header={{
              className: 'mb-8',
              avatarClassName: 'size-16',
              lines: ['h-9', 'mt-2 h-6', 'mt-1 h-5'],
            }}
            panels={[]}
          />
          <ResultsSkeleton />
        </PageSkeleton>
      }
    >
      <ParticipantPageContent {...props} />
    </Suspense>
  );
}

async function ParticipantPageContent({
  params,
  searchParams,
}: ParticipantPageProps) {
  const session = await requireSession();
  const { slug } = await params;

  // The participant header, the movie list and the member's seen marks do
  // not depend on each other, so read them in parallel.
  const participantPromise = getMamParticipantBySlug(slug);
  const seenIdsPromise = getSeenMovieIds(session.user.id);
  const { title, imdb, page, limit } = await loadMamMoviesSearchParams(
    searchParams
  );
  const [participant, moviesData, seenIds] = await Promise.all([
    participantPromise,
    getMamMovies({
      title,
      imdb,
      participants: slug, // Filter by this participant's slug
      page,
      limit,
    }),
    seenIdsPromise,
  ]);
  const seenSet = new Set(seenIds);

  if (!participant) {
    notFound();
  }

  const { movies, pagination } = moviesData;

  // Get the participant's pick for each movie to show their review/score
  const moviesWithPicks = movies.map((movie) => {
    const participantPick = movie.picks.find(
      (pick) => pick.participant.slug === slug
    );
    return {
      movie,
      userPick: participantPick
        ? {
            review: participantPick.review,
            score: participantPick.score,
          }
        : undefined,
    };
  });

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto px-4 pb-8 pt-6">
        {/* Header */}
        <BreadcrumbLabel label={participant.displayName} />
        <div className="mb-8">
          <div className="flex items-center gap-4 mb-4">
            <Avatar className="h-16 w-16 border-2 border-yellow-500">
              <AvatarImage
                src={participant.user?.image || undefined}
                alt={participant.displayName}
              />
              <AvatarFallback className="bg-yellow-500/20 text-yellow-500 text-lg font-bold">
                {getInitials(participant.displayName)}
              </AvatarFallback>
            </Avatar>
            <div>
              <h1 className="text-3xl font-bold mb-2">{participant.displayName}</h1>
              <p className="text-muted-foreground">
                Lista personal de Míralas Antes de Morir
              </p>
              {participant.userId && (
                <Link
                  href={memberHref({ slug: null, id: participant.userId })}
                  className="mt-1 inline-block text-sm text-primary hover:underline"
                >
                  Ver perfil
                </Link>
              )}
            </div>
          </div>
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
                No hay películas en esta lista
              </h3>
              <p className="text-muted-foreground">
                {participant.displayName} aún no ha seleccionado películas para su
                lista personal.
              </p>
            </div>
          ) : (
            <div className="isolate grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-4">
              {moviesWithPicks.map(({ movie, userPick }) => (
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
              ))}
            </div>
          )}
          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-2">
              {pagination.hasPrevPage && (
                <Link
                  href={`/mam/participant/${slug}?${new URLSearchParams({
                    ...Object.fromEntries(
                      Object.entries({ title, imdb }).filter(
                        ([, value]) => value !== ''
                      )
                    ),
                    page: (page - 1).toString(),
                  }).toString()}`}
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
                  href={`/mam/participant/${slug}?${new URLSearchParams({
                    ...Object.fromEntries(
                      Object.entries({ title, imdb }).filter(
                        ([, value]) => value !== ''
                      )
                    ),
                    page: (page + 1).toString(),
                  }).toString()}`}
                  className="px-3 py-2 text-sm border rounded-md hover:bg-accent transition-colors"
                >
                  Siguiente
                </Link>
              )}
            </div>
          )}
        </SeenSelectionProvider>
      </div>
    </div>
  );
}
