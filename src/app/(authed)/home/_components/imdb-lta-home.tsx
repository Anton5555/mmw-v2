import Link from 'next/link';
import { connection } from 'next/server';
import { ImdbLtaPhase } from '@generated/prisma/client';
import { AppImage } from '@/components/ui/app-image';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getCurrentSession } from '@/lib/get-session';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import { getOpenBatchHomeSummary } from '@/lib/api/imdb-lta-batches';
import { posterSrc } from '@/lib/poster-src';

function ImdbLtaTeaser() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-zinc-900 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight text-white">
          IMDB LTA
        </h2>
        <p className="text-sm text-zinc-400">
          El ranking del club con las películas que nominamos entre todos.
        </p>
      </div>
      <Button asChild className="w-full sm:w-auto">
        <Link href="/imdb-lta">Ir a IMDB LTA</Link>
      </Button>
    </div>
  );
}

/** Open lote with posters and the member's own progress; a teaser otherwise. */
export async function ImdbLtaHome() {
  await connection();
  const session = await getCurrentSession();
  if (!session?.user) return <ImdbLtaTeaser />;

  const phase = await getImdbLtaPhase();
  if (phase !== ImdbLtaPhase.RATING_OPEN) return <ImdbLtaTeaser />;

  const summary = await getOpenBatchHomeSummary(session.user.id);
  if (!summary) return <ImdbLtaTeaser />;

  const { batchNumber, movies, doneCount, total } = summary;
  const finished = total > 0 && doneCount >= total;
  const percent = total > 0 ? Math.min(100, (doneCount / total) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-sm font-medium text-zinc-400">IMDB LTA</h2>
          <p className="text-xl font-semibold tracking-tight text-white">
            Lote #{batchNumber}
          </p>
        </div>
        <Link
          href="/imdb-lta/lote"
          className="text-sm text-zinc-400 transition-colors hover:text-yellow-500"
        >
          Ver lote
        </Link>
      </div>

      <ul className="flex snap-x gap-3 overflow-x-auto pb-2 sm:gap-4">
        {movies.map((movie) => (
          <li
            key={movie.id}
            className="w-28 shrink-0 snap-start sm:w-0 sm:min-w-0 sm:flex-1"
          >
            <Link
              href="/imdb-lta/lote"
              aria-label={movie.title}
              className="relative block aspect-[2/3] overflow-hidden rounded-sm bg-card ring-1 ring-border transition-shadow hover:ring-primary/70"
            >
              {movie.posterUrl && (
                <AppImage
                  src={posterSrc(movie.posterUrl, 'w185')}
                  alt={movie.title}
                  fill
                  sizes="(max-width: 640px) 112px, 10vw"
                  className="object-cover"
                />
              )}
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-4 rounded-xl border border-border bg-zinc-900 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full space-y-2 sm:max-w-sm">
          <p className="text-sm text-zinc-300">
            {finished
              ? 'Ya votaste este lote'
              : `Votaste ${doneCount} de ${total}`}
          </p>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={doneCount}
            aria-label="Tu progreso en el lote"
            className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
        <Button asChild className="w-full sm:w-auto">
          {finished ? (
            <Link href="/imdb-lta/rate">Ver Revisar</Link>
          ) : (
            <Link href="/imdb-lta/lote">Votar el lote</Link>
          )}
        </Button>
      </div>
    </div>
  );
}

export function ImdbLtaHomeSkeleton() {
  return <Skeleton className="h-72 w-full rounded-xl" />;
}
