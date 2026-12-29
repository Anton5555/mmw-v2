'use client';

import { FilmSlate } from './film-slate';
import { useFilmSlate } from '@/lib/contexts/film-slate-context';

export function FilmSlateWrapper() {
  const { isShowing, slateData, onAnimationComplete, onExitComplete } =
    useFilmSlate();

  if (!slateData) return null;

  return (
    <FilmSlate
      // A new slate starts its animations over, even while the last one fades.
      key={slateData.id}
      scene={slateData.scene}
      take={slateData.take}
      isLeaving={!isShowing}
      onAnimationComplete={onAnimationComplete}
      onExitComplete={onExitComplete}
    />
  );
}
