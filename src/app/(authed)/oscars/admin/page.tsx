import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  getActiveEdition,
  getAdminOscarEditions,
  getOscarCategories,
} from '@/lib/api/oscars';
import { OscarWinnersForm } from '@/components/oscars/oscar-winners-form';
import { OscarEditionList } from '@/components/oscars/oscar-edition-list';
import { OscarEditionSetup } from '@/components/oscars/oscar-edition-setup';
import { getCurrentSession } from '@/lib/get-session';
import { PageSkeleton, RowsSkeleton } from '@/components/shared/page-skeletons';

// The preview looks up about 120 films on TMDB, which can exceed the default.
export const maxDuration = 60;

export default function OscarsAdminPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto px-4 py-12 max-w-6xl"
          headerClassName="mb-6"
          subtitleClassName="h-12 sm:h-6"
        >
          <RowsSkeleton count={4} rowClassName="h-20" />
        </PageSkeleton>
      }
    >
      <OscarsAdminPageContent />
    </Suspense>
  );
}

async function OscarsAdminPageContent() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  // Check if user is admin
  if (session.user.role !== 'admin') {
    redirect('/oscars');
  }

  const [edition, editions] = await Promise.all([
    getActiveEdition(),
    getAdminOscarEditions(),
  ]);
  const categories = edition ? await getOscarCategories(edition.id) : [];
  const nextYear = Math.max(new Date().getFullYear(), ...editions.map((e) => e.year + 1));

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto px-4 py-12 max-w-6xl space-y-14">
        <section className="space-y-6">
          <header>
            <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">
              Ediciones
            </h1>
            <p className="text-muted-foreground mt-2">
              Creá la edición del año que viene pegando el JSON. Queda inactiva hasta que la actives.
            </p>
          </header>
          <OscarEditionList editions={editions} />
          <h2 className="text-xl font-bold">Nueva edición</h2>
          <OscarEditionSetup defaultYear={nextYear} />
        </section>

        <section>
          <header className="mb-10">
            <h2 className="text-balance text-3xl sm:text-4xl md:text-5xl">
              Administrar Ganadores
            </h2>
            {edition ? (
              <p className="text-zinc-500 mt-2">
                Ingresa los ganadores de la {edition.year}ª edición de los Premios de la Academia.
              </p>
            ) : (
              <p className="text-muted-foreground mt-2">No hay edición activa.</p>
            )}
          </header>
          {edition && <OscarWinnersForm categories={categories} editionId={edition.id} />}
        </section>
      </div>
    </div>
  );
}
