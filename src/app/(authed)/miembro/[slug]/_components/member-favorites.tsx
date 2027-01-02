import Link from 'next/link';
import type { MemberFavorites as Favorites } from '@/lib/api/member-favorites';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Poster, PosterRow, SectionCard } from './member-sections';

/** Podium places, in DOM order 1, 2, 3. From `sm` up #1 sits in the middle. */
const PLACES = [
  {
    cell: 'col-span-2 w-40 justify-self-center sm:col-span-1 sm:col-start-2 sm:w-full sm:max-w-52',
    sizes: '13rem',
  },
  { cell: 'w-28 justify-self-center sm:col-start-1 sm:w-full sm:max-w-40', sizes: '10rem' },
  { cell: 'w-28 justify-self-center sm:col-start-3 sm:w-full sm:max-w-40', sizes: '10rem' },
];

const movieHref = (movie: { movieId: number; inMam: boolean }) =>
  movie.inMam ? `/mam/movie/${movie.movieId}` : `/year-tops/movie/${movie.movieId}`;

const linkClass = 'inline-block text-sm font-medium text-yellow-400 hover:text-yellow-300';

/** Favourites of all time. Empty, only the owner sees an invitation. */
export function MemberFavorites({
  favorites: { podium, runnersUp },
  isOwn,
}: {
  favorites: Favorites;
  isOwn: boolean;
}) {
  if (podium.length === 0 && runnersUp.length === 0) {
    return isOwn ? (
      <div className="mb-4 space-y-2 rounded-3xl border border-border bg-zinc-950/60 p-6 text-sm text-zinc-400">
        <p>Elegí tus tres películas de todos los tiempos.</p>
        <Link href="/mi-podio" className={linkClass}>
          Armar mi podio
        </Link>
      </div>
    ) : null;
  }

  return (
    <div className="mb-4">
      <SectionCard eyebrow="De todos los tiempos" title="Podio">
        {podium.length > 0 && (
          <ol className="grid grid-cols-2 items-start gap-4 sm:mx-auto sm:max-w-2xl sm:grid-cols-[1fr_1.3fr_1fr]">
            {podium.map((movie, index) => (
              <li
                key={movie.movieId}
                className={cn('min-w-0 space-y-2 text-center sm:row-start-1', PLACES[index]?.cell)}>
                <Poster
                  src={movie.posterUrl}
                  title={movie.title}
                  href={movieHref(movie)}
                  sizes={PLACES[index]?.sizes}
                />
                <Badge variant={index === 0 ? 'default' : 'secondary'}>#{index + 1}</Badge>
                <p className="line-clamp-2 break-words text-sm font-semibold text-zinc-100">
                  {movie.title}
                </p>
                {movie.note && (
                  <p className="break-words text-xs leading-relaxed text-zinc-400">{movie.note}</p>
                )}
              </li>
            ))}
          </ol>
        )}
        {runnersUp.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
              Casi entran
            </h3>
            <PosterRow>
              {runnersUp.map((movie) => (
                <div key={movie.movieId} className="w-24 shrink-0 snap-start space-y-1">
                  <Poster
                    src={movie.posterUrl}
                    title={movie.title}
                    href={movieHref(movie)}
                    sizes="6rem"
                  />
                  <p className="line-clamp-2 break-words text-xs text-zinc-400">{movie.title}</p>
                </div>
              ))}
            </PosterRow>
          </div>
        )}
        {isOwn && (
          <Link href="/mi-podio" className={linkClass}>
            Editar
          </Link>
        )}
      </SectionCard>
    </div>
  );
}
