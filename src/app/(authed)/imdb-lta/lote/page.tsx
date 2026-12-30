import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { ImdbLtaPhase } from '@generated/prisma/client';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import { requireSession } from '@/lib/require-session';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';
import { LoteContent } from '../_components/lote-content';

export default function ImdbLtaLotePage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="mx-auto w-full px-4 py-8 sm:max-w-screen-sm md:max-w-screen-md lg:max-w-5xl xl:max-w-[1600px] xl:px-8 2xl:max-w-[1800px]"
          innerClassName="mx-auto w-full max-w-xl lg:max-w-4xl xl:max-w-6xl 2xl:max-w-7xl"
          tabs
        >
          <DetailSkeleton panels={['h-[32rem]']} />
        </PageSkeleton>
      }
    >
      <ImdbLtaLotePageContent />
    </Suspense>
  );
}

async function ImdbLtaLotePageContent() {
  const session = await requireSession();
  const phase = await getImdbLtaPhase();

  if (
    phase !== ImdbLtaPhase.RATING_OPEN &&
    phase !== ImdbLtaPhase.RATING_CLOSED
  ) {
    redirect('/imdb-lta');
  }

  return (
    <LoteContent
      userId={session.user.id}
      isAdmin={session.user.role === 'admin'}
      phase={phase}
    />
  );
}
