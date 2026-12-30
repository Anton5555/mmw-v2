'use client';

import { AppImage } from '@/components/ui/app-image';
import { useOpenMovieSheet } from '@/components/movie/movie-sheet-host';
import { CardPoster, usePosterCard } from '@/components/movie/poster-card';
import type { QueVeoMovie } from '@/lib/api/watch-availability';
import { POSTER_CARD_SIZES, posterSrc } from '@/lib/poster-src';

const MAX_LOGOS = 3;

export function QueVeoCard({
  movie,
  eager,
}: {
  movie: QueVeoMovie;
  /** Load the poster right away (first cards of the page). */
  eager?: boolean;
}) {
  const openMovie = useOpenMovieSheet();
  const title = movie.originalLanguage === 'es' ? movie.originalTitle : movie.title;
  const extra = movie.providers.length - MAX_LOGOS;
  const poster = usePosterCard({
    movieId: movie.id,
    title,
    posterUrl: movie.posterUrl,
    sizes: POSTER_CARD_SIZES,
  });

  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-sm bg-card ring-1 ring-border transition-shadow duration-200 hover:ring-primary/70"
      {...poster.cardProps}
    >
      <button
        type="button"
        onClick={(e) => openMovie(movie.id, e.currentTarget)}
        className="group block text-left"
      >
        <div
          className="poster-box relative aspect-[2/3] overflow-hidden"
          {...poster.boxProps}
        >
          {!!movie.posterUrl && (
            <CardPoster role={poster.role}>
              <AppImage
                src={posterSrc(movie.posterUrl)}
                alt=""
                fill
                className="object-cover transition-transform duration-300 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105"
                sizes={POSTER_CARD_SIZES}
                loading={eager ? 'eager' : undefined}
              />
            </CardPoster>
          )}
        </div>
        <div className="space-y-0.5 border-t border-border px-3 pt-2.5">
          <h3 className="line-clamp-2 text-balance text-sm font-semibold leading-snug">
            {title}
          </h3>
          <span className="text-xs tabular-nums text-muted-foreground">
            {movie.releaseYear}
          </span>
        </div>
      </button>
      {movie.providers.length > 0 && (
        <div className="flex items-center gap-1.5 px-3 pb-3 pt-2">
          {movie.providers.slice(0, MAX_LOGOS).map((provider) => (
            <span
              key={provider.id}
              title={provider.name}
              className="relative size-6 shrink-0 overflow-hidden rounded-md bg-zinc-800"
            >
              {provider.logoPath && (
                <AppImage
                  src={`https://image.tmdb.org/t/p/w92${provider.logoPath}`}
                  alt={provider.name}
                  fill
                  sizes="24px"
                  className="object-cover"
                />
              )}
            </span>
          ))}
          {extra > 0 && (
            <span className="text-xs tabular-nums text-muted-foreground">+{extra}</span>
          )}
        </div>
      )}
    </div>
  );
}
