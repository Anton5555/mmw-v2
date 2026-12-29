import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { ImdbLtaPhase } from '@generated/prisma/client';
import {
  getImdbLtaPhase,
  listRateableCandidates,
} from '@/lib/api/imdb-lta';
import { loadImdbLtaRateSearchParams } from '@/lib/searchParams';
import {
  imdbLtaLegacyRatingFilterSchema,
  imdbLtaRatingFilterSchema,
  type ImdbLtaRatingFilter,
} from '@/lib/validations/imdb-lta';
import { getWatchBadgesForCurrentUser } from '@/lib/api/watch-providers';
import { ImdbLtaPhaseNav } from '../_components/imdb-lta-phase-nav';
import { RatingPageClient } from './_components/rating-page-client';
import { RevisarProgressCard } from './_components/revisar-progress-card';
import { RevisarMyNominations } from './_components/revisar-my-nominations';
import { BonusNominationSection } from '../_components/bonus-nomination-section';
import { getCurrentSession } from '@/lib/get-session';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';

interface RatePageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

function resolveRateFilter(rawFilter: string): {
  filter: ImdbLtaRatingFilter;
  onlyShort: boolean;
} {
  const parsed = imdbLtaRatingFilterSchema.safeParse(rawFilter);
  if (parsed.success) {
    return { filter: parsed.data, onlyShort: false };
  }

  const legacy = imdbLtaLegacyRatingFilterSchema.safeParse(rawFilter);
  if (legacy.success) {
    return {
      filter: 'pending',
      onlyShort: legacy.data === 'needs_votes',
    };
  }

  return { filter: 'pending', onlyShort: false };
}

function serializeMovie(
  m: Awaited<ReturnType<typeof listRateableCandidates>>['movies'][number],
  hideAggregates: boolean
) {
  return {
    id: m.id,
    title: m.title,
    originalTitle: m.originalTitle,
    originalLanguage: m.originalLanguage,
    releaseDate: m.releaseDate.toISOString(),
    posterUrl: m.posterUrl,
    imdbId: m.imdbId,
    tmdbId: m.tmdbId,
    nominationCount: m.nominationCount,
    ratingCount: hideAggregates ? 0 : m.ratingCount,
    averageScore: hideAggregates ? null : m.averageScore,
    userNominated: m.userNominated,
    userScore: m.userScore,
    batchState: m.batchState,
    userSkipped: m.userSkipped,
    userWantToWatch: m.userWantToWatch,
  };
}

export default function ImdbLtaRatePage({ searchParams }: RatePageProps) {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="mx-auto w-full px-4 py-8 sm:max-w-screen-sm md:max-w-screen-md lg:max-w-5xl xl:max-w-[1600px] xl:px-8 2xl:max-w-[1800px]"
          tabs
        >
          <DetailSkeleton panels={['h-72 sm:h-52', 'h-96']} />
        </PageSkeleton>
      }
    >
      <ImdbLtaRatePageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ImdbLtaRatePageContent({ searchParams }: RatePageProps) {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const phase = await getImdbLtaPhase();

  if (
    phase !== ImdbLtaPhase.RATING_OPEN &&
    phase !== ImdbLtaPhase.RATING_CLOSED
  ) {
    redirect('/imdb-lta');
  }

  const raw = await loadImdbLtaRateSearchParams(searchParams);
  const resolved = resolveRateFilter(raw.filter);
  const filter = resolved.filter;
  const onlyShort =
    filter === 'pending' && (resolved.onlyShort || raw.short);

  const list = await listRateableCandidates(session.user.id, {
    filter,
    onlyShort,
    page: raw.page,
    limit: raw.limit,
  });

  // Where to watch only for the lists of movies the member hasn't seen.
  const watchBadges =
    filter === 'want_to_watch' || filter === 'not_seen'
      ? await getWatchBadgesForCurrentUser(list.movies.map((movie) => movie.id))
      : {};

  const isRatingOpen = phase === ImdbLtaPhase.RATING_OPEN;
  const isAdmin = session.user.role === 'admin';

  return (
    <div className="mx-auto w-full px-4 py-8 sm:max-w-screen-sm md:max-w-screen-md lg:max-w-5xl xl:max-w-[1600px] xl:px-8 2xl:max-w-[1800px]">
      <div className="w-full">
        <ImdbLtaPhaseNav
          phase={phase}
          currentPath="/imdb-lta/rate"
          isAdmin={isAdmin}
        />
        <div className="space-y-6">
          <RevisarProgressCard progress={list.progress} />
          <RatingPageClient
            movies={list.movies.map((movie) =>
              serializeMovie(movie, isRatingOpen)
            )}
            pagination={list.pagination}
            counts={list.counts}
            isRatingOpen={isRatingOpen}
            filter={filter}
            watchBadges={watchBadges}
            onlyShort={onlyShort}
          />
          {isRatingOpen && <BonusNominationSection userId={session.user.id} />}
          <RevisarMyNominations
            nominations={list.myNominations.map((movie) => ({
              id: movie.id,
              title: movie.title,
              originalTitle: movie.originalTitle,
              releaseDate: movie.releaseDate.toISOString(),
              posterUrl: movie.posterUrl,
              imdbId: movie.imdbId,
              batchState: movie.batchState,
              userScore: movie.userScore,
            }))}
          />
        </div>
      </div>
    </div>
  );
}
