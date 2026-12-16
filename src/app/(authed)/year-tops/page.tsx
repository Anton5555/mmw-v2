import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { NotebookPen } from 'lucide-react';
import { YearTopsHero } from '@/components/year-tops-hero';
import { YearTopAdminPanel } from '@/components/year-tops/admin-panel';
import { LoadingSpinner } from '@/components/shared/loading-spinner';
import { getPublishedYears } from '@/lib/api/year-top';
import { getLatestSeason, listSubmissionStatus } from '@/lib/api/year-top-submission';
import { getCurrentSession } from '@/lib/get-session';

export default function YearTopsPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <YearTopsPageContent />
    </Suspense>
  );
}

async function YearTopsPageContent() {
  // Opt into per-request rendering so new Date() usage downstream stays legal
  await connection();

  // Only public years: a season that is open or closed keeps its picks private.
  const [availableYears, season, session] = await Promise.all([
    getPublishedYears(),
    getLatestSeason(),
    getCurrentSession(),
  ]);

  const isAdmin = session?.user?.role === 'admin';
  const submissions =
    isAdmin && season && season.status !== 'PUBLISHED'
      ? await listSubmissionStatus(season.year)
      : [];
  const submitting = season && season.status !== 'PUBLISHED' ? season : null;

  return (
    <div className="min-h-svh bg-background text-white selection:bg-yellow-500/30">
      <div className="container mx-auto space-y-8 px-4 py-12">
        {submitting && (
          <Link
            href="/year-tops/mi-top"
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-white/20"
          >
            <NotebookPen className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            <div>
              <p className="font-semibold text-foreground">Mi Top del Año {submitting.year}</p>
              <p className="text-sm text-muted-foreground">
                {submitting.status === 'OPEN'
                  ? 'Armá tu lista y anotá en el borrador lo que vas viendo.'
                  : 'Ya cerró. Podés ver tus listas y tu borrador.'}
              </p>
            </div>
          </Link>
        )}
        {isAdmin && (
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
        )}
        <YearTopsHero availableYears={availableYears} />
      </div>
    </div>
  );
}
