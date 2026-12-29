import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  getActiveEdition,
  getOscarLeaderboard,
  getOscarPredictionStats,
} from '@/lib/api/oscars';
import { OscarResultsPageClient } from '@/components/oscars/oscar-results-page-client';
import { hasArchiveLink } from '@/lib/api/oscars-archive';
import { ArchiveLink } from '@/components/oscars/archive-link';
import { getCurrentSession } from '@/lib/get-session';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';

export default function OscarsResultsPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto max-w-6xl px-4 py-12"
          headerClassName="mb-10"
          subtitleClassName="mt-3 h-12 sm:h-6"
        >
          <DetailSkeleton panels={['h-64', 'h-96']} />
        </PageSkeleton>
      }
    >
      <OscarsResultsPageContent />
    </Suspense>
  );
}

async function OscarsResultsPageContent() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const edition = await getActiveEdition();
  const showArchiveLink = await hasArchiveLink(
    edition?.id ?? null,
    new Date(),
  );

  if (!edition) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background p-4 text-white">
        <div className="text-center space-y-4">
          <h1 className="text-4xl">
            No hay edición activa
          </h1>
          <p className="text-muted-foreground">
            No hay ninguna edición de los Oscars disponible en este momento.
          </p>
          {showArchiveLink && <ArchiveLink />}
        </div>
      </div>
    );
  }

  const [leaderboard, stats] = await Promise.all([
    getOscarLeaderboard(edition.id),
    getOscarPredictionStats(edition.id),
  ]);

  const ceremonyStarted =
    edition.ceremonyDate && new Date(edition.ceremonyDate) <= new Date();

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto max-w-6xl px-4 py-12">
        <header className="mb-10">
          <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">
            Resultados {edition.year}
          </h1>
          <p className="mt-3 text-zinc-400">
            {ceremonyStarted
              ? 'Clasificación y ganadores de Los Oscalos.'
              : 'Los resultados se actualizan cuando empieza la ceremonia.'}
          </p>
          {!ceremonyStarted && edition.ceremonyDate && (
            <p className="mt-2 text-sm text-zinc-500">
              Ceremonia:{' '}
              {new Date(edition.ceremonyDate).toLocaleString('es-ES', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
          )}
          {showArchiveLink && (
  <div className="mt-3">
    <ArchiveLink />
  </div>
)}
        </header>
        <OscarResultsPageClient
          initialLeaderboard={leaderboard}
          initialStats={stats}
          edition={edition}
        />
      </div>
    </div>
  );
}
