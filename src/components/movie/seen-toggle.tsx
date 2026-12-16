'use client';

import { Eye } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSeenMark } from './use-seen-mark';

/** "La vi" toggle for the movie detail (full page and sheet). */
export function SeenToggle({
  movieId,
  seen,
}: {
  movieId: number;
  seen: boolean;
}) {
  const mark = useSeenMark(movieId, seen);

  return (
    <button
      type="button"
      aria-pressed={mark.seen}
      onClick={mark.toggle}
      className={cn(
        'inline-flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary pointer-coarse:min-h-10',
        mark.seen
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-card text-foreground hover:border-primary hover:text-primary'
      )}
    >
      <Eye className="size-3.5" strokeWidth={mark.seen ? 2.5 : 2} aria-hidden />
      {mark.seen ? 'Vista' : 'La vi'}
    </button>
  );
}
