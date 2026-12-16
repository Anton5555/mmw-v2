'use client';

import { parseAsBoolean, parseAsInteger, useQueryStates } from 'nuqs';
import { cn } from '@/lib/utils';

/** "Ocultar las que vi": URL param `ocultarVistas`, resolved on the server. */
export function SeenFilterSwitch() {
  const [{ ocultarVistas: hide }, setParams] = useQueryStates(
    {
      ocultarVistas: parseAsBoolean.withDefault(false),
      // Back to the first page: the filtered set is shorter.
      page: parseAsInteger,
    },
    { shallow: false, history: 'replace', clearOnDefault: true }
  );

  return (
    <button
      type="button"
      role="switch"
      aria-checked={hide}
      onClick={() => void setParams({ ocultarVistas: !hide, page: null })}
      className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary pointer-coarse:min-h-10"
    >
      <span
        aria-hidden
        className={cn(
          'relative h-5 w-9 rounded-full border border-border transition-colors',
          hide ? 'bg-primary' : 'bg-card'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-3.5 rounded-full bg-foreground transition-[left]',
            hide ? 'left-[1.1rem]' : 'left-0.5'
          )}
        />
      </span>
      Ocultar las que vi
    </button>
  );
}
