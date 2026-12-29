import { AppImage } from '@/components/ui/app-image';
import Link from 'next/link';
import { getCurrentSession } from '@/lib/get-session';
import { getSeenOrRatedMovieIds } from '@/lib/api/movie-seen';
import { getQueVeoMovies, getUserWatchPrefs } from '@/lib/api/watch-availability';
import { posterSrc } from '@/lib/poster-src';
import { Skeleton } from '@/components/ui/skeleton';

const POSTERS = 4;

/** Up to 4 posters of what the member can stream tonight; renders nothing when there is none. */
export async function QueVeoHome() {
  const session = await getCurrentSession();
  if (!session?.user) return null;

  const [prefs, seenIds] = await Promise.all([
    getUserWatchPrefs(session.user.id),
    getSeenOrRatedMovieIds(session.user.id),
  ]);
  const { mam, lists, lta } = await getQueVeoMovies({
    country: prefs.country,
    providerIds: prefs.providerIds,
    scope: 'servicios',
    mamPage: 1,
    listsPage: 1,
    ltaPage: 1,
    // Same default as ¿Qué veo hoy?: what the member already saw stays out.
    excludeMovieIds: seenIds,
  });
  const movies = [...mam.movies, ...lists.movies, ...lta.movies].slice(0, POSTERS);
  if (movies.length === 0) return null;

  return (
    <section className="container mx-auto px-4 lg:px-8 space-y-4">
      <div className="flex items-end justify-between border-b border-border pb-4">
        <h2 className="text-xl font-semibold tracking-tight text-white">¿Qué veo hoy?</h2>
        <Link
          href="/que-veo"
          className="text-sm text-zinc-400 transition-colors hover:text-yellow-500"
        >
          Ver todo
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {movies.map((movie) => {
          const title = movie.originalLanguage === 'es' ? movie.originalTitle : movie.title;
          return (
            <li key={movie.id}>
              <Link
                href={`/que-veo?movie=${movie.id}`}
                className="relative block aspect-[2/3] overflow-hidden rounded-sm bg-card ring-1 ring-border transition-shadow hover:ring-primary/70"
              >
                {movie.posterUrl && (
                  <AppImage
                    src={posterSrc(movie.posterUrl)}
                    alt={title}
                    fill
                    sizes="(max-width: 640px) 50vw, 25vw"
                    className="object-cover"
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function QueVeoHomeSkeleton() {
  return (
    <div className="container mx-auto px-4 lg:px-8 space-y-4">
      <div className="border-b border-border pb-4">
        <Skeleton className="h-7 w-40" />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: POSTERS }, (_, i) => (
          <Skeleton key={i} className="aspect-[2/3] w-full rounded-sm" />
        ))}
      </div>
    </div>
  );
}
