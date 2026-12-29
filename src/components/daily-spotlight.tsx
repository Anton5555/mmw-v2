import { AppImage } from '@/components/ui/app-image';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { DailyRecommendationData } from '@/lib/api/daily-recommendation';
import { posterSrc } from '@/lib/poster-src';
import { getInitials } from '@/lib/utils/initials';
import { cn } from '@/lib/utils';

interface DailySpotlightProps {
  recommendation: DailyRecommendationData;
  /** The spotlight is the first thing on the page: load it at once, no fade-in. */
  leading?: boolean;
}

export function DailySpotlight({
  recommendation,
  leading = false,
}: DailySpotlightProps) {
  const imageLoading = leading
    ? ({ loading: 'eager', fetchPriority: 'high' } as const)
    : {};
  const frameClass = cn(
    'relative aspect-[4/5] overflow-hidden rounded-2xl border sm:aspect-video border-border bg-zinc-900 group',
    !leading && 'animate-scale-in'
  );

  if (recommendation.type === 'movie') {
    const { movie, curator } = recommendation;
    const rank = movie.mamRank;

    return (
      <div className={frameClass}>
        <AppImage
          {...imageLoading}
          src={posterSrc(movie.posterUrl, 'w780') || '/placeholder-poster.jpg'}
          alt={movie.title}
          fill
          className="object-cover opacity-60 transition-[transform,opacity] duration-300 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105 group-hover:opacity-75"
          // Smaller than the slot on phones, on purpose: the poster is dimmed behind
          // text, and w500 is less than half of w780 for the page's largest paint.
          sizes="(max-width: 640px) 42vw, (max-width: 768px) 100vw, 66vw"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent" />

        <div className="absolute inset-x-0 bottom-0 space-y-3 p-5 sm:p-6 md:p-8">
          {curator && (
            <div className="flex items-center gap-3">
              <Avatar className="h-8 w-8 border border-yellow-500">
                <AvatarImage
                  src={curator.image || undefined}
                  alt={curator.name}
                />
                <AvatarFallback className="bg-yellow-500/20 text-yellow-500 text-[10px] font-bold">
                  {getInitials(curator.name)}
                </AvatarFallback>
              </Avatar>
              <p className="text-xs text-zinc-400">
                Sugerencia de <span className="text-white">{curator.name}</span>
                {rank && (
                  <span className="ml-2 text-yellow-500">#{rank} MAM</span>
                )}
              </p>
            </div>
          )}
          <h3 className="text-balance text-2xl sm:text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
            {movie.title}
          </h3>
          <Button asChild className="bg-white text-black font-semibold rounded-lg px-5 hover:bg-zinc-100">
            <Link href={`/mam/movie/${movie.id}`}>Ver detalles</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (recommendation.type === 'list') {
    const { list, curator } = recommendation;

    return (
      <div className={frameClass}>
        <AppImage
          {...imageLoading}
          src={list.imgUrl || '/placeholder-list.jpg'}
          alt={list.name}
          fill
          className="object-cover opacity-60 transition-[transform,opacity] duration-300 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105 group-hover:opacity-75"
          sizes="(max-width: 768px) 100vw, 66vw"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent" />

        <div className="absolute inset-x-0 bottom-0 space-y-3 p-5 sm:p-6 md:p-8">
          {curator && (
            <div className="flex items-center gap-3">
              <Avatar className="h-8 w-8 border border-yellow-500">
                <AvatarImage
                  src={curator.image || undefined}
                  alt={curator.name}
                />
                <AvatarFallback className="bg-yellow-500/20 text-yellow-500 text-[10px] font-bold">
                  {getInitials(curator.name)}
                </AvatarFallback>
              </Avatar>
              <p className="text-xs text-zinc-400">
                Lista de <span className="text-white">{curator.name}</span>
              </p>
            </div>
          )}
          <h3 className="text-balance text-2xl sm:text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
            {list.name}
          </h3>
          {list.description && (
            <p className="max-w-md text-sm text-zinc-400 line-clamp-2">
              {list.description}
            </p>
          )}
          <Button asChild className="bg-white text-black font-semibold rounded-lg px-5 hover:bg-zinc-100">
            <Link href={`/lists/${list.id}`}>Ver lista</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (recommendation.type === 'participant') {
    const { participant, curator } = recommendation;
    const picksCount = participant._count?.picks;

    return (
      <div className={frameClass}>
        <div className="absolute inset-0 bg-gradient-to-br from-yellow-500/10 via-zinc-900 to-zinc-950" />
        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent" />

        <div className="absolute inset-x-0 bottom-0 space-y-3 p-5 sm:p-6 md:p-8">
          {curator && (
            <div className="flex items-center gap-3">
              <Avatar className="h-8 w-8 border border-yellow-500">
                <AvatarImage
                  src={curator.image || undefined}
                  alt={curator.name}
                />
                <AvatarFallback className="bg-yellow-500/20 text-yellow-500 text-[10px] font-bold">
                  {getInitials(curator.name)}
                </AvatarFallback>
              </Avatar>
              <p className="text-xs text-zinc-400">
                Lista de <span className="text-white">{curator.name}</span>
              </p>
            </div>
          )}
          <h3 className="text-balance text-2xl sm:text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
            {participant.displayName}
          </h3>
          {picksCount !== undefined && (
            <p className="max-w-md text-sm text-zinc-400">
              {picksCount} películas en su lista personal
            </p>
          )}
          <Button asChild className="bg-white text-black font-semibold rounded-lg px-5 hover:bg-zinc-100">
            <Link href={`/mam/participant/${participant.slug}`}>Ver lista</Link>
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
