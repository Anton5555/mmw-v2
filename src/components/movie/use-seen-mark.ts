'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { setMovieSeenAction } from '@/lib/actions/movies/set-movie-seen';

const FALLBACK_ERROR = 'No se pudo guardar. Probá de nuevo.';

/**
 * Optimistic seen state for one movie. The local value only counts while the
 * server value it was based on is unchanged; once a refresh brings a new
 * `seen`, it is dropped.
 */
export function useSeenMark(movieId: number, seen: boolean) {
  const [local, setLocal] = useState<{ base: boolean; value: boolean } | null>(
    null
  );
  const [pending, startTransition] = useTransition();
  // Dropped, not just ignored: if the server value later went back to `base` (a
  // bulk mark after an unmark), a kept local value would apply again.
  if (local && local.base !== seen) setLocal(null);
  const current = local && local.base === seen ? local.value : seen;

  const toggle = () => {
    const next = !current;
    setLocal({ base: seen, value: next });
    startTransition(async () => {
      try {
        const result = await setMovieSeenAction({ movieId, seen: next });
        if (!result.ok) {
          setLocal(null);
          toast.error(result.error || FALLBACK_ERROR);
        }
      } catch {
        setLocal(null);
        toast.error(FALLBACK_ERROR);
      }
    });
  };

  return { seen: current, pending, toggle };
}
