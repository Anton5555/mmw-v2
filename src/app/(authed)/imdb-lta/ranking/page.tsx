import { Suspense } from 'react';
import { AppImage } from '@/components/ui/app-image';
import Link from 'next/link';
import { Film, Star, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ImdbLtaPhase } from '@generated/prisma/client';
import { getImdbLtaPhase, listOfficialRanking } from '@/lib/api/imdb-lta';
import { redirect } from 'next/navigation';
import { ImdbLtaPhaseNav } from '../_components/imdb-lta-phase-nav';
import { getCurrentSession } from '@/lib/get-session';
import { PageSkeleton, RowsSkeleton } from '@/components/shared/page-skeletons';
import { posterSrc } from '@/lib/poster-src';
import { distinctOriginalTitle } from '@/lib/original-title';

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

  const { movies } = await listOfficialRanking();

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <ImdbLtaPhaseNav
          phase={phase}
          currentPath="/imdb-lta/ranking"
          isAdmin={session.user.role === 'admin'}
        />

        <header className="mb-8 space-y-3">
          <h1 className="flex items-center gap-2 text-3xl">
            <Trophy className="h-7 w-7 text-yellow-500" />
            Ranking IMDB LTA
          </h1>
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-sm font-bold uppercase tracking-wider text-primary">
              Ranking oficial
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Cerramos los puntajes. Este es el resultado final — no hay más
              cambios.
            </p>
          </div>
          <p className="text-xs text-zinc-500">
            Orden: promedio de mayor a menor · empate por cantidad de puntajes ·
            después por título. Las nominaciones no suman puntos.
          </p>
        </header>

        {movies.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-6 py-16 text-center">
            <Trophy className="mx-auto mb-4 h-10 w-10 text-zinc-600" />
            <p className="text-sm text-zinc-400">
              Todavía no hay películas con 5 o más puntajes.
            </p>
          </div>
        ) : (
          <ol className="space-y-3">
            {movies.map((movie) => {
              const src = posterSrc(movie.posterUrl, 'w185');
              const originalTitle = distinctOriginalTitle(movie);
              return (
                <li
                  key={movie.id}
                  className="flex items-center gap-4 rounded-2xl border border-border bg-zinc-950/60 p-3"
                >
                  <span className="w-10 shrink-0 text-center font-black italic text-yellow-500">
                    #{movie.rank}
                  </span>
                  <Link
                    href={`/imdb-lta/movie/${movie.id}`}
                    aria-label={`Ver ficha de ${movie.title}`}
                    className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-zinc-900 transition-colors hover:border-yellow-400/60"
                  >
                    {src ? (
                      <AppImage
                        src={src}
                        alt={movie.title}
                        fill
                        className="object-cover"
                        sizes="56px"
                      />
                    ) : (
                      <Film className="m-auto mt-6 h-5 w-5 text-zinc-600" />
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black uppercase italic">
                      <Link
                        href={`/imdb-lta/movie/${movie.id}`}
                        className="hover:text-yellow-400"
                      >
                        {movie.title}
                      </Link>
                    </p>
                    {originalTitle && (
                      <p className="truncate text-xs text-zinc-500">
                        {originalTitle}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge className="bg-yellow-500/20 text-yellow-400 hover:bg-yellow-500/20">
                        <Star className="mr-1 h-3 w-3 fill-yellow-400" />
                        {movie.averageScore.toFixed(2)} / 10
                      </Badge>
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                        {movie.ratingCount}{' '}
                        {movie.ratingCount === 1 ? 'puntaje' : 'puntajes'}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
