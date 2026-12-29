import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { ImdbLtaPhase } from '@generated/prisma/client';
import {
  getImdbLtaPhase,
  listAdminLotes,
  listAdminNominationSnapshot,
  listAdminRatingSnapshot,
  type AdminLote,
} from '@/lib/api/imdb-lta';
import { getOpenBatch } from '@/lib/api/imdb-lta-batches';
import {
  getBonusAnnounceState,
  getBonusNominationStats,
  getBonusNominationWindow,
  listBonusNominations,
} from '@/lib/api/imdb-lta-bonus';
import { getCurrentSession } from '@/lib/get-session';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';
import { ImdbLtaPhaseNav } from '../_components/imdb-lta-phase-nav';
import { ImdbLtaAdminPhaseSwitcher } from '../_components/imdb-lta-admin-phase-switcher';
import { ImdbLtaAdminBatchPanel } from '../_components/imdb-lta-admin-batch-panel';
import { ImdbLtaAdminBonusPanel } from '../_components/imdb-lta-admin-bonus-panel';
import { ImdbLtaAdminNominationsOverview } from '../_components/imdb-lta-admin-nominations-overview';
import {
  ImdbLtaAdminRatings,
  type AdminLoteView,
  type AdminRatingsView,
} from '../_components/imdb-lta-admin-ratings';

// The lote button on this page posts the rotate action here. Hobby's default
// is 10s, and Telegram sendMediaGroup of 10 posters exceeds that — the group
// still gets the album, but the function dies before announcedAt is saved.
export const maxDuration = 60;

const votedAtFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
});

function lotesFrom(
  view: AdminRatingsView,
  lotes: AdminLote[]
): AdminLoteView[] {
  const votesByMovieId = new Map(view.movies.map((movie) => [movie.id, movie]));

  return lotes.map((lote) => ({
    id: lote.id,
    number: lote.number,
    status: lote.status,
    openedAt: votedAtFormatter.format(lote.openedAt),
    closedAt: lote.closedAt ? votedAtFormatter.format(lote.closedAt) : null,
    movies: lote.movies.map((movie) => {
      const rated = votesByMovieId.get(movie.id);
      return {
        id: movie.id,
        title: movie.title,
        originalTitle: movie.originalTitle,
        posterUrl: movie.posterUrl,
        imdbId: movie.imdbId,
        year: movie.year,
        position: movie.position,
        ratingCount: rated?.ratingCount ?? 0,
        averageScore: rated?.averageScore ?? null,
        nominators: movie.nominators,
        votes: rated?.votes ?? [],
        skips: movie.skips,
      };
    }),
  }));
}

export default function ImdbLtaAdminVotesPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto px-4 py-8"
          innerClassName="mx-auto max-w-5xl"
          tabs
        >
          <DetailSkeleton panels={['h-40', 'h-64', 'h-96']} />
        </PageSkeleton>
      }
    >
      <ImdbLtaAdminVotesPageContent />
    </Suspense>
  );
}

async function ImdbLtaAdminVotesPageContent() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  if (session.user.role !== 'admin') {
    redirect('/imdb-lta');
  }

  const [
    phase,
    snapshot,
    loteSnapshot,
    adminNominationSnapshot,
    openBatch,
    bonusWindow,
    bonusStats,
    bonusPicks,
  ] = await Promise.all([
    getImdbLtaPhase(),
    listAdminRatingSnapshot(),
    listAdminLotes(),
    listAdminNominationSnapshot(),
    getOpenBatch(),
    getBonusNominationWindow(),
    getBonusNominationStats(),
    listBonusNominations(),
  ]);
  const bonusAnnounce = await getBonusAnnounceState(bonusWindow);

  const view: AdminRatingsView = {
    movieCount: snapshot.movieCount,
    totalRatings: snapshot.totalRatings,
    voterCount: snapshot.voterCount,
    movies: snapshot.movies.map((movie) => ({
      id: movie.id,
      title: movie.title,
      originalTitle: movie.originalTitle,
      posterUrl: movie.posterUrl,
      imdbId: movie.imdbId,
      ratingCount: movie.ratingCount,
      averageScore: movie.averageScore,
      votes: movie.votes.map((vote) => ({
        userId: vote.userId,
        name: vote.name,
        score: vote.score,
        votedAt: votedAtFormatter.format(vote.createdAt),
      })),
    })),
    people: snapshot.people.map((person) => ({
      userId: person.userId,
      name: person.name,
      ratingCount: person.ratingCount,
      averageScore: person.averageScore,
      ratings: person.ratings.map((rating) => ({
        movieId: rating.movieId,
        title: rating.title,
        score: rating.score,
        votedAt: votedAtFormatter.format(rating.createdAt),
      })),
    })),
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <ImdbLtaPhaseNav
          phase={phase}
          currentPath="/imdb-lta/admin"
          isAdmin
        />

        <ImdbLtaAdminPhaseSwitcher currentPhase={phase} />

        <ImdbLtaAdminBatchPanel
          ratingOpen={phase === ImdbLtaPhase.RATING_OPEN}
          openBatch={
            openBatch
              ? {
                  number: openBatch.batch.number,
                  openedAt: openBatch.batch.openedAt.toISOString(),
                  movieCount: openBatch.movies.length,
                  announced: openBatch.batch.announcedAt !== null,
                  movies: openBatch.movies.map((movie) => ({
                    id: movie.id,
                    title: movie.title,
                    year: movie.releaseDate.getUTCFullYear(),
                  })),
                }
              : null
          }
        />

        {(phase === ImdbLtaPhase.RATING_OPEN ||
          bonusWindow.status !== 'inactive') && (
          <ImdbLtaAdminBonusPanel
            ratingOpen={phase === ImdbLtaPhase.RATING_OPEN}
            window={{
              status: bonusWindow.status,
              openedAt: bonusWindow.openedAt?.toISOString() ?? null,
              endsAt: bonusWindow.endsAt?.toISOString() ?? null,
              closedAt: bonusWindow.closedAt?.toISOString() ?? null,
            }}
            openAnnounced={bonusAnnounce.openAnnounced}
            closeAnnounced={bonusAnnounce.closeAnnounced}
            eligibleCount={bonusStats.eligibleCount}
            usedCount={bonusStats.usedCount}
            picks={bonusPicks.map((pick) => ({
              id: pick.id,
              movieId: pick.movie.id,
              title:
                pick.movie.originalLanguage === 'es'
                  ? pick.movie.originalTitle
                  : pick.movie.title,
              year: pick.movie.releaseDate.getUTCFullYear(),
              posterUrl: pick.movie.posterUrl,
              nominatorName: pick.nominatorName,
              createdAt: pick.createdAt.toISOString(),
            }))}
          />
        )}

        <ImdbLtaAdminNominationsOverview
          snapshot={{
            uniqueMovies: adminNominationSnapshot.uniqueMovies,
            totalNominations: adminNominationSnapshot.totalNominations,
            listCount: adminNominationSnapshot.listCount,
            submittedListCount: adminNominationSnapshot.submittedListCount,
            participants: adminNominationSnapshot.participants.map((p) => ({
              userId: p.userId,
              name: p.name,
              nominationCount: p.nominationCount,
              submittedAt: p.submittedAt?.toISOString() ?? null,
            })),
            movies: adminNominationSnapshot.movies,
          }}
        />

        <header className="mb-8">
          <p className="text-xs font-black uppercase tracking-widest text-yellow-400">
            Admin
          </p>
          <h1 className="mt-1 text-3xl font-black uppercase italic tracking-tight">
            Votos
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Películas, personas y lotes por separado. Buscá por nombre o
            filtrá por persona para ver solo sus nominaciones y puntajes.
          </p>
        </header>

        <ImdbLtaAdminRatings
          snapshot={view}
          lotes={lotesFrom(view, loteSnapshot.lotes)}
          picks={loteSnapshot.picks}
        />
      </div>
    </div>
  );
}
