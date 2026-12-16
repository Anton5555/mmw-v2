'use client';

import { parseAsBoolean, parseAsInteger, useQueryStates } from 'nuqs';
import { cn } from '@/lib/utils';

/** "Mostrar las que ya vi" on ¿Qué veo hoy?: URL param `mostrarVistas`, resolved on the server. */
export function ShowSeenSwitch() {
  const [{ mostrarVistas: show }, setParams] = useQueryStates(
    {
      mostrarVistas: parseAsBoolean.withDefault(false),
      // Back to the first page of every section: the set changes.
      pagina: parseAsInteger,
      paginaListas: parseAsInteger,
      paginaLta: parseAsInteger,
    },
    { shallow: false, history: 'replace', clearOnDefault: true }
  );

  return (
    <button
      type="button"
      role="switch"
      aria-checked={show}
      onClick={() => void setParams({
          mostrarVistas: !show,
          pagina: null,
          paginaListas: null,
          paginaLta: null,
        })}
      className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary pointer-coarse:min-h-10"
    >
      <span
        aria-hidden
        className={cn(
          'relative h-5 w-9 rounded-full border border-border transition-colors',
          show ? 'bg-primary' : 'bg-card'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-3.5 rounded-full bg-foreground transition-[left]',
            show ? 'left-[1.1rem]' : 'left-0.5'
          )}
        />
      </span>
      Mostrar las que ya vi
    </button>
  );
}
