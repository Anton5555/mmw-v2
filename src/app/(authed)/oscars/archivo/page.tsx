import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getArchivedEditions } from '@/lib/api/oscars-archive';
import { getCurrentSession } from '@/lib/get-session';
import { LoadingSpinner } from '@/components/shared/loading-spinner';

export default function OscarsArchivePage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <OscarsArchivePageContent />
    </Suspense>
  );
}

async function OscarsArchivePageContent() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const editions = await getArchivedEditions(new Date());

  return (
    <div className="min-h-svh bg-background text-white">
      <div className="container mx-auto max-w-4xl px-4 py-12">
        <header className="mb-10">
          <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">
            Ediciones anteriores
          </h1>
        </header>

        {editions.length === 0 ? (
          <p className="text-muted-foreground">
            Todavía no hay ediciones terminadas.
          </p>
        ) : (
          <ul className="space-y-3">
            {editions.map((edition) => (
              <li key={edition.id}>
                <Link
                  href={`/oscars/archivo/${edition.year}`}
                  className="block rounded-xl border border-border bg-zinc-900/50 p-5 transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <h2 className="text-xl font-bold">Oscalos {edition.year}</h2>
                  <p className="mt-1 text-sm text-zinc-300">
                    {edition.categoriesWithWinner === 0
                      ? 'Sin resultados cargados'
                      : edition.winners
                        ? edition.winners.names.length > 1
                          ? `Empate: ${edition.winners.names.join(', ')}`
                          : `Ganó ${edition.winners.names[0]} con ${edition.winners.score}/${edition.categoriesWithWinner}`
                        : 'Nadie acertó todavía'}
                  </p>
                  <p className="mt-1 text-sm text-zinc-500">
                    {edition.ballots} {edition.ballots === 1 ? 'boleta' : 'boletas'}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
