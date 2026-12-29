import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { NotebookPen, ShieldCheck } from 'lucide-react';
import { YearTopsHero } from '@/components/year-tops-hero';
import { Skeleton } from '@/components/ui/skeleton';
import { PageSkeleton, RowsSkeleton } from '@/components/shared/page-skeletons';
import { getPublishedYears, getYearTopCovers } from '@/lib/api/year-top';
import { getLatestSeason } from '@/lib/api/year-top-submission';
import { requireSession } from '@/lib/require-session';

export default function YearTopsPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto px-4 py-12"
          headerClassName="mb-12"
          headerExtra={<Skeleton className="mt-6 h-[34px] w-48" />}
        >
          <RowsSkeleton
            count={4}
            className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4"
            rowClassName="h-[134px] rounded-xl md:h-[339px] lg:h-[269px] xl:h-[317px] 2xl:h-[348px]"
          />
        </PageSkeleton>
      }
    >
      <YearTopsPageContent />
    </Suspense>
  );
}

async function YearTopsPageContent() {
  // Opt into per-request rendering so new Date() usage downstream stays legal
  await connection();

  const session = await requireSession();

  // Only public years: a season that is open or closed keeps its picks private.
  const [availableYears, covers, season] = await Promise.all([
    getPublishedYears(),
    getYearTopCovers(),
    getLatestSeason(),
  ]);

  const isAdmin = session.user.role === 'admin';
  const submitting = season && season.status !== 'PUBLISHED' ? season : null;

  return (
    <div className="min-h-svh bg-background text-white selection:bg-yellow-500/30">
      <div className="container mx-auto space-y-8 px-4 py-12">
        {isAdmin && (
          <div className="flex justify-end">
            <Link
              href="/year-tops/admin"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 text-xs text-muted-foreground transition-colors hover:border-white/20 hover:text-foreground"
            >
              <ShieldCheck className="size-4" aria-hidden />
              Administrar
            </Link>
          </div>
        )}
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
        <YearTopsHero availableYears={availableYears} covers={covers} />
      </div>
    </div>
  );
}
