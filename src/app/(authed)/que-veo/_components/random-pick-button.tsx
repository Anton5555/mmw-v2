'use client';

import { Dices } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOpenMovieSheet } from '@/components/movie/movie-sheet-host';

/** Picks one of the movies already loaded on the page, at random. */
export function RandomPickButton({ movieIds }: { movieIds: number[] }) {
  const openMovie = useOpenMovieSheet();

  return (
    <Button
      type="button"
      disabled={movieIds.length === 0}
      onClick={() => {
        const id = movieIds[Math.floor(Math.random() * movieIds.length)];
        if (id !== undefined) openMovie(id);
      }}
      className="h-9 shrink-0 px-4 font-semibold [&_svg]:size-4"
    >
      <Dices aria-hidden />
      Elegí por mí
    </Button>
  );
}
