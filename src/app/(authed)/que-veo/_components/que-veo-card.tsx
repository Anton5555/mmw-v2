'use client';

import { AppImage } from '@/components/ui/app-image';
import { Film } from 'lucide-react';
import { useOpenMovieSheet } from '@/components/movie/movie-sheet-host';
import type { QueVeoMovie } from '@/lib/api/watch-availability';

const MAX_LOGOS = 3;

export function QueVeoCard({ movie }: { movie: QueVeoMovie }) {
  const openMovie = useOpenMovieSheet();
  const title = movie.originalLanguage === 'es' ? movie.originalTitle : movie.title;
  const extra = movie.providers.length - MAX_LOGOS;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-sm bg-card ring-1 ring-border transition-shadow duration-200 hover:ring-primary/70">
      <button
        type="button"
        onClick={() => openMovie(movie.id)}
        className="group block text-left"
        aria-label={`Ver ${title}`}
      >
        <div className="relative aspect-[2/3] overflow-hidden bg-background">
          {movie.posterUrl ? (
            <AppImage
              src={`https://image.tmdb.org/t/p/w500${movie.posterUrl}`}
              alt={title}
              fill
              className="object-cover transition-transform duration-300 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105"
              sizes="(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 25vw"
            />
          ) : (
            <div className="flex size-full items-center justify-center bg-muted">
              <Film className="size-12 text-muted-foreground" />
            </div>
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
