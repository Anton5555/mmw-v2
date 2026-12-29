import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { getClosedEditionArchive } from '@/lib/api/oscars-archive';
import { loadOscarArchiveSearchParams } from '@/lib/searchParams';
import { getCurrentSession } from '@/lib/get-session';
import { PageSkeleton, RowsSkeleton } from '@/components/shared/page-skeletons';
import { TabNav } from '@/components/shared/tab-nav';
import { Skeleton } from '@/components/ui/skeleton';
import { ArchiveLeaderboard } from '../_components/archive-leaderboard';
import { ArchiveCategories } from '../_components/archive-categories';

interface OscarsArchiveEditionPageProps {
  params: Promise<{ year: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default function OscarsArchiveEditionPage(
  props: OscarsArchiveEditionPageProps,
) {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto max-w-4xl px-4 py-12"
          headerClassName="mb-6"
          headerExtra={<Skeleton className="mt-6 h-[45px] w-full" />}
        >
          <RowsSkeleton count={6} rowClassName="h-16" />
        </PageSkeleton>
      }
    >
      <OscarsArchiveEditionContent {...props} />
    </Suspense>
  );
}

async function OscarsArchiveEditionContent({
  params,
  searchParams,
}: OscarsArchiveEditionPageProps) {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const { year: yearParam } = await params;
  if (!/^\d{4}$/.test(yearParam)) {
    notFound();
  }
  const year = Number(yearParam);

  const { vista } = await loadOscarArchiveSearchParams(searchParams);

  // Null for a missing edition and for one that is still open.
  const archive = await getClosedEditionArchive(year, new Date());
  if (!archive) {
    notFound();
  }

  const base = `/oscars/archivo/${year}`;
  const { categoriesWithWinner, leaderboard } = archive;

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto max-w-4xl px-4 py-12">
        <header className="mb-6">
          <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">
            Oscalos {year}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {archive.ballots.length}{' '}
            {archive.ballots.length === 1 ? 'boleta' : 'boletas'}
          </p>
          <TabNav
            className="mt-6"
            label={`Oscalos ${year}`}
            items={[
              { href: base, label: 'Tabla', active: vista === 'tabla' },
              {
                href: `${base}?vista=categorias`,
                label: 'Categorías',
                active: vista === 'categorias',
              },
            ]}
          />
        </header>

        {vista === 'tabla' ? (
          categoriesWithWinner === 0 ? (
            <p className="text-muted-foreground">Sin resultados cargados</p>
          ) : (
            <ArchiveLeaderboard
              leaderboard={leaderboard}
              ballots={archive.ballots}
              categories={archive.categories}
              nominees={archive.nominees}
              categoriesWithWinner={categoriesWithWinner}
              currentUserId={session.user.id}
            />
          )
        ) : (
          <ArchiveCategories
            categories={archive.categories}
            ballotCount={archive.ballots.length}
          />
        )}
      </div>
    </div>
  );
}
