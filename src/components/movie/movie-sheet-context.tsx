'use client';

import { createContext, use, useDeferredValue, useState } from 'react';
import { parseAsInteger, useQueryState } from 'nuqs';

/** `view-transition-name` shared by a card poster and the sheet poster. */
export const POSTER_TRANSITION_NAME = 'movie-poster';

export const movieParam = parseAsInteger.withOptions({ history: 'push' });

/** The tapped card whose poster travels to the sheet and back. */
interface PosterSource {
  cardId: string;
  movieId: number;
  title: string;
  posterUrl: string;
  /** `sizes` of the card's image. */
  sizes: string;
  /** Page of the card: `?movie=` elsewhere has no card to fly from. */
  pathname: string;
  /** The tapped link or button: gets focus back when the sheet closes. */
  trigger: HTMLElement;
}

function useMovieSheetState() {
  const [movieId, setMovieId] = useQueryState('movie', movieParam);
  // The deferred render is its own transition however the URL changed (nuqs
  // setter or the back button), which is what `<ViewTransition>` animates.
  const shownId = useDeferredValue(movieId);
  const [source, setSource] = useState<PosterSource | null>(null);
  return { movieId, shownId, setMovieId, source, setSource };
}

const MovieSheetContext = createContext<ReturnType<
  typeof useMovieSheetState
> | null>(null);

export function MovieSheetProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MovieSheetContext value={useMovieSheetState()}>
      {children}
    </MovieSheetContext>
  );
}

function useOptionalMovieSheet() {
  return use(MovieSheetContext);
}

export function useMovieSheet() {
  const sheet = useOptionalMovieSheet();
  if (!sheet) throw new Error('useMovieSheet needs a MovieSheetProvider');
  return sheet;
}

/**
 * Part a card's poster plays: `source` carries the shared name, `away` means
 * the poster is in the sheet, `idle` is any other card.
 */
export function usePosterRole(
  cardId: string,
  movieId: number
): 'idle' | 'source' | 'away' {
  const sheet = useOptionalMovieSheet();
  const source = sheet?.source;
  if (source?.cardId !== cardId || source.movieId !== movieId) return 'idle';
  return sheet?.shownId === movieId ? 'away' : 'source';
}
