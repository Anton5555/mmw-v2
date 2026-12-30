import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { ImdbLtaPhase } from '@generated/prisma/client';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import { requireSession } from '@/lib/require-session';
import { PageSkeleton, RowsSkeleton } from '@/components/shared/page-skeletons';
import { RankingContent } from '../_components/ranking-content';

export default function ImdbLtaRankingPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto px-4 py-8"
          innerClassName="mx-auto max-w-3xl"
          tabs
          headerClassName="mb-8"
          titleClassName="sm:h-9 md:h-9"
          subtitleClassName="mt-3 h-[158px] sm:h-[106px]"
        >
          <RowsSkeleton count={8} rowClassName="h-[106px]" poster />
        </PageSkeleton>
      }
    >
      <ImdbLtaRankingPageContent />
    </Suspense>
  );
}

async function ImdbLtaRankingPageContent() {
  const session = await requireSession();
  const phase = await getImdbLtaPhase();

  if (phase === ImdbLtaPhase.RATING_OPEN) {
    redirect('/imdb-lta/lote');
  }

  if (phase !== ImdbLtaPhase.RATING_CLOSED) {
    redirect('/imdb-lta');
  }

  return (
    <RankingContent isAdmin={session.user.role === 'admin'} phase={phase} />
  );
}
