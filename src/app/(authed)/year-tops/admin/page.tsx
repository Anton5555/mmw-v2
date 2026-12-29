import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { YearTopAdminPanel } from '@/components/year-tops/admin-panel';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';
import { loadYearTopsAdmin } from '@/lib/api/year-top-admin';
import { getCurrentSession } from '@/lib/get-session';

export default function YearTopsAdminPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton className="container mx-auto max-w-4xl px-4 py-12">
          <DetailSkeleton panels={['h-48', 'h-96']} />
        </PageSkeleton>
      }
    >
      <YearTopsAdminPageContent />
    </Suspense>
  );
}

async function YearTopsAdminPageContent() {
  // Opt into per-request rendering so new Date() usage stays legal
  await connection();

  const data = await loadYearTopsAdmin(await getCurrentSession());
  if (data.access === 'no-session') redirect('/api/auth/clear-session');
  if (data.access === 'forbidden') redirect('/year-tops');

  const { season, submissions } = data;

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto max-w-4xl space-y-8 px-4 py-12">
        <YearTopAdminPanel
          season={
            season
              ? {
                  year: season.year,
                  status: season.status,
                  closesAt: season.closesAt?.toISOString() ?? null,
                }
              : null
          }
          submissions={submissions}
          defaultYear={new Date().getFullYear()}
        />
      </div>
    </div>
  );
}
