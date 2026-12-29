import { Eye } from 'lucide-react';

interface Progress {
  seen: number;
  total: number;
}

function Bar({ seen, total }: Progress) {
  const pct = total > 0 ? Math.min(100, Math.round((seen / total) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label="Películas vistas"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={seen}
      className="h-1 w-full max-w-xs overflow-hidden rounded-full bg-border"
    >
      <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** MAM header: the member's own progress on the top MAM and on all of MAM. */
export function MamSeenProgress({
  top,
  all,
}: {
  top: Progress;
  all: Progress;
}) {
  if (all.seen === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Marcá las que viste con{' '}
        <Eye
          className="inline size-3.5 align-[-0.125em]"
          aria-label="el ojo"
        />{' '}
        para ver tu progreso.
      </p>
    );
  }

  // Ties on the dense rank can make the top more than 100 movies.
  const topLabel = top.total === 100 ? 'del top MAM' : 'del top 100 MAM';

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium tabular-nums text-foreground">
        Viste {top.seen} de las {top.total} {topLabel}
      </p>
      <Bar {...top} />
      <p className="text-xs tabular-nums text-muted-foreground">
        {all.seen} de {all.total} en todo MAM
      </p>
    </div>
  );
}

/** List header: how many of the list's movies the member saw. */
export function ListSeenProgress({ seen, total }: Progress) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium tabular-nums text-zinc-200">
        Viste {seen} de {total}
      </p>
      <Bar seen={seen} total={total} />
    </div>
  );
}
