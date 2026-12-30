'use client';

import { ViewTransition } from 'react';
import { AppImage } from '@/components/ui/app-image';
import { Calendar, Film } from 'lucide-react';
import ReactCountryFlag from 'react-country-flag';
import { cn } from '@/lib/utils';
import { GlassButton } from '../ui/glass-button';
import type { MamMovieWithPicks } from '@/lib/validations/mam';
import { SeenToggle } from './seen-toggle';
import { posterSrc } from '@/lib/poster-src';
import { releaseYear } from '@/lib/utils/release-year';
import { POSTER_TRANSITION_NAME } from './movie-sheet-context';

/**
 * Poster that lands where the card's poster was. It asks for the card's
 * `sizes`, so the browser reuses the file it already has.
 */
function FlightPoster({
  posterUrl,
  alt,
  sizes,
}: {
  posterUrl: string;
  alt: string;
  sizes: string;
}) {
  return (
    <ViewTransition
      name={POSTER_TRANSITION_NAME}
      share="movie-poster"
      default="none"
    >
      <AppImage
        src={posterSrc(posterUrl)}
        alt={alt}
        fill
        className="object-cover"
        sizes={sizes}
        loading="eager"
        decoding="sync"
      />
    </ViewTransition>
  );
}

/**
 * Loading state of the compact hero for a sheet opened from a card. Poster and
 * title use the same classes as `MovieHero`; the placeholders stand in for the
 * meta line and buttons, which wrap onto two rows on phones.
 */
export function MovieHeroPreview({
  title,
  posterUrl,
  sizes,
}: {
  title: string;
  posterUrl: string;
  sizes: string;
}) {
  return (
    <div className="relative w-full overflow-hidden border-b border-border">
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
      <div className="relative pb-6 pt-6">
        <div className="px-4">
          <div className="grid grid-cols-[88px_1fr] gap-4 sm:grid-cols-[110px_1fr]">
            <div className="relative self-start">
              <div className="aspect-[2/3] overflow-hidden rounded-sm ring-1 ring-border">
                <FlightPoster
                  posterUrl={posterUrl}
                  alt={title}
                  sizes={sizes}
                />
              </div>
            </div>
            <div className="flex flex-col justify-end space-y-4">
              <div className="space-y-2">
                <h1 className="text-balance text-2xl font-bold">
                  {title}
                </h1>
                <div className="h-12 w-3/4 animate-pulse rounded bg-white/5 sm:h-5" />
              </div>
              <div className="flex flex-col gap-3 sm:flex-row" aria-hidden>
                <div className="h-[30px] w-20 animate-pulse rounded-sm bg-white/5 pointer-coarse:h-10" />
                <div className="h-[30px] w-40 animate-pulse rounded-sm bg-white/5 pointer-coarse:h-10" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface MovieHeroProps {
  movie: MamMovieWithPicks;
  rank?: number;
  director?: string;
  genre?: string;
  seen?: boolean;
  /** Compact layout for the details sheet (no viewport-height hero). */
  compact?: boolean;
  /** Set when the poster pairs with a card's: its `sizes` (compact only). */
  flightSizes?: string;
}

export function MovieHero({
  movie,
  rank,
  director,
  genre,
  seen = false,
  compact = false,
  flightSizes,
}: MovieHeroProps) {
  const displayTitle =
    movie.originalLanguage === 'es' ? movie.originalTitle : movie.title;
  const year = releaseYear(movie.releaseDate);
  const displayRank = rank ?? movie.rank;
  const countryCodes = movie.countryCodes ?? [];

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden border-b border-border',
        // Full page: tuck under the breadcrumb trail
        !compact && '-mt-11 flex min-h-[50svh] items-end md:min-h-[60svh]'
      )}
    >
      {movie.posterUrl && (
        <AppImage
          src={posterSrc(movie.posterUrl, 'w185')}
          alt={displayTitle}
          fill
          priority
          className="scale-110 object-cover opacity-20 blur-2xl"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
      {!compact && (
        <div className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-background/90 to-transparent" />
      )}

      {/* Content Overlay */}
      <div
        className={cn(
          compact ? 'relative pb-6 pt-6' : 'relative w-full pb-12 pt-20'
        )}
      >
        <div
          className={cn(
            compact ? 'px-4' : 'container mx-auto px-4'
          )}
        >
          <div
            className={cn(
              'grid gap-8',
              compact ? 'grid-cols-[88px_1fr] gap-4 sm:grid-cols-[110px_1fr]' : 'md:grid-cols-[300px_1fr]'
            )}
          >
            {/* Floating Poster */}
            <div
              className={cn('relative', compact ? 'self-start' : 'hidden md:block')}
            >
              <div className="aspect-[2/3] overflow-hidden rounded-sm ring-1 ring-border">
                {movie.posterUrl &&
                  (compact && flightSizes ? (
                    <FlightPoster
                      posterUrl={movie.posterUrl}
                      alt={displayTitle}
                      sizes={flightSizes}
                    />
                  ) : (
                    <AppImage
                      src={posterSrc(movie.posterUrl)}
                      alt={displayTitle}
                      fill
                      className="object-cover"
                      sizes={compact ? '(max-width: 640px) 88px, 110px' : '300px'}
                    />
                  ))}
              </div>
              {displayRank && (
                <div
                  className={cn(
                    'absolute left-0 top-0 flex items-center justify-center bg-primary px-2 font-display font-bold tabular-nums text-primary-foreground',
                    compact ? 'h-8 min-w-8' : 'h-12 min-w-12'
                  )}
                >
                  <span className={compact ? 'text-base' : 'text-2xl'}>
                    #{displayRank}
                  </span>
                </div>
              )}
            </div>

            {/* Header Info */}
            <div className={cn('flex flex-col justify-end', compact ? 'space-y-4' : 'space-y-6')}>
              <div className="space-y-2">
                <h1
                  className={cn(
                    'text-balance font-bold leading-[0.95]',
                    compact
                      ? 'text-2xl'
                      : 'text-3xl sm:text-4xl md:text-5xl xl:text-6xl'
                  )}
                >
                  {displayTitle}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground sm:gap-x-4">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" /> {year}
                  </span>
                  <span aria-hidden className="hidden h-3 w-px bg-border sm:block" />
                  <span className="flex items-center gap-1.5">
                    <Film className="h-4 w-4" /> {genre || 'Cine'}
                  </span>
                  {countryCodes.length > 0 && (
                    <>
                      <span aria-hidden className="hidden h-3 w-px bg-border sm:block" />
                      <span className="flex items-center gap-1">
                        {countryCodes.map((code) => (
                          <ReactCountryFlag
                            key={code}
                            countryCode={code}
                            svg
                            className="rounded-[2px] shadow-sm"
                            style={{
                              width: '1.1rem',
                              height: '0.8rem',
                            }}
                            aria-label={code}
                          />
                        ))}
                      </span>
                    </>
                  )}
                  {director && (
                    <>
                      <span aria-hidden className="hidden h-3 w-px bg-border sm:block" />
                      <span className="text-foreground">
                        Dirigido por {director}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* External Links as Glass Buttons */}
              <div className="flex flex-wrap gap-3">
                <SeenToggle key={movie.id} movieId={movie.id} seen={seen} />
                {movie.letterboxdUrl && (
                  <GlassButton
                    href={movie.letterboxdUrl}
                    variant="compact"
                    showExternalIcon
                  >
                    Letterboxd
                  </GlassButton>
                )}
                {movie.imdbId && (
                  <GlassButton
                    href={`https://imdb.com/title/${movie.imdbId}`}
                    variant="compact"
                    showExternalIcon
                  >
                    IMDB
                  </GlassButton>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
