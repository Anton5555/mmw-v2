'use client';

import { useId, ViewTransition } from 'react';
import { POSTER_TRANSITION_NAME, usePosterRole } from './movie-sheet-context';

/**
 * The card side of the poster flight. `cardProps` go on the card root (or its
 * link), `boxProps` on the `.poster-box`, and `role` to `CardPoster`.
 */
export function usePosterCard({
  movieId,
  title,
  posterUrl,
  sizes,
}: {
  movieId: number;
  title: string;
  posterUrl: string;
  /** Same as the card image's, so the sheet loads the same file. */
  sizes: string;
}) {
  const cardId = useId();
  const role = usePosterRole(cardId, movieId);
  return {
    role,
    // Read by the sheet host when the card is tapped.
    cardProps: {
      'data-poster-card': cardId,
      'data-poster-title': title,
      'data-poster-url': posterUrl || undefined,
      'data-poster-sizes': sizes,
    },
    // The flying poster is captured apart, which would bare the icon.
    boxProps: { 'data-poster-flight': role !== 'idle' || undefined },
  };
}

/** Gone while the poster is in the sheet, so the two can pair. */
export function CardPoster({
  role,
  children,
}: {
  role: ReturnType<typeof usePosterRole>;
  children: React.ReactNode;
}) {
  if (role === 'away') return null;
  return (
    <ViewTransition
      name={role === 'source' ? POSTER_TRANSITION_NAME : undefined}
      share="movie-poster"
      default="none"
    >
      {children}
    </ViewTransition>
  );
}
