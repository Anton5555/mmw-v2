import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { PartyPopper } from 'lucide-react';
import { getCurrentSession } from '@/lib/get-session';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import { loadSeasonRecap } from '@/lib/api/imdb-lta-recap';
import { ImdbLtaPhase } from '@generated/prisma/client';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';
import { ImdbLtaPhaseNav } from '../_components/imdb-lta-phase-nav';
import { RecapClub } from './_components/recap-club';
import { RecapPersonal } from './_components/recap-personal';

export default function ImdbLtaRecapPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto px-4 py-8"
          innerClassName="mx-auto max-w-3xl space-y-8"
          tabs
          headerClassName="space-y-2"
          titleClassName="sm:h-9 md:h-9"
          subtitleClassName="h-20 sm:h-10"
        >
          <DetailSkeleton panels={['h-96', 'h-96']} />
        </PageSkeleton>
      }
    >
      <ImdbLtaRecapPageContent />
    </Suspense>
  );
}

async function ImdbLtaRecapPageContent() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const phase = await getImdbLtaPhase();

  if (phase === ImdbLtaPhase.RATING_OPEN) {
    redirect('/imdb-lta/lote');
  }

  if (phase !== ImdbLtaPhase.RATING_CLOSED) {
    redirect('/imdb-lta');
  }

  // The loader checks the phase again: the recap never leaves the server early.
  const recap = await loadSeasonRecap(session.user.id);
  if (!recap) {
    redirect('/imdb-lta');
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-8">
        <ImdbLtaPhaseNav
          phase={phase}
          currentPath="/imdb-lta/resumen"
          isAdmin={session.user.role === 'admin'}
        />

        <header className="space-y-2">
          <h1 className="flex items-center gap-2 text-3xl font-black uppercase italic tracking-tight">
            <PartyPopper className="h-7 w-7 text-yellow-500" />
            Resumen de la temporada
          </h1>
          <p className="text-sm text-muted-foreground">
            La temporada terminó, así que acá sí se puede comparar con el club.
            Los puntajes de cada persona siguen siendo privados: solo ves los
            tuyos y los promedios del club.
          </p>
        </header>

        <RecapPersonal
          personal={recap.personal}
          memberName={session.user.name}
        />
        <RecapClub club={recap.club} />
      </div>
    </div>
  );
}
