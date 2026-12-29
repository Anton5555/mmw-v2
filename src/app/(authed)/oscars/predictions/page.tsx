import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getActiveEdition, getOscarPredictionStats } from '@/lib/api/oscars';
import { OscarPredictionsView } from '@/components/oscars/oscar-predictions-view';
import { getCurrentSession } from '@/lib/get-session';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';

export default function OscarsPredictionsPage() {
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
      <OscarsPredictionsPageContent />
    </Suspense>
  );
}

async function OscarsPredictionsPageContent() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const edition = await getActiveEdition();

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
        </div>
      </div>
    );
  }

  const stats = await getOscarPredictionStats(edition.id);

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto max-w-6xl px-4 py-12">
        <header className="mb-10">
          <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">
            Predicciones
          </h1>
          <p className="mt-3 text-zinc-400">
            Lo que la comunidad apuesta en cada categoría. Oscalos {edition.year}.
          </p>
        </header>
        <OscarPredictionsView stats={stats} edition={edition} />
      </div>
    </div>
  );
}
