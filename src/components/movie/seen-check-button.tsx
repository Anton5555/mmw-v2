'use client';

import { Eye } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSeenMark } from './use-seen-mark';

/**
 * Small eye button for poster cards. Render it outside the card's link and
 * inside an element with the `group` class: it only shows on hover/focus on
 * desktop while unseen, always on touch and always when seen.
 */
export function SeenCheckButton({
  movieId,
  seen,
  className,
}: {
  movieId: number;
  seen: boolean;
  className?: string;
}) {
  const mark = useSeenMark(movieId, seen);
  const label = mark.seen ? 'Quitar de vistas' : 'Marcar como vista';

  return (
    <button
      type="button"
      aria-pressed={mark.seen}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        mark.toggle();
      }}
      className={cn(
        'absolute right-2 top-2 z-20 flex size-8 cursor-pointer items-center justify-center rounded-full border shadow-sm transition-[opacity,background-color,border-color,color,transform] duration-150 ease-out active:scale-90 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        mark.seen
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-white/30 bg-background/80 text-white backdrop-blur-sm hover:border-primary hover:text-primary [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100',
        className
      )}
    >
      <Eye className="size-4" strokeWidth={mark.seen ? 2.5 : 2} aria-hidden />
    </button>
  );
}
