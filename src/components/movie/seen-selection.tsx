'use client';

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ListChecks, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { markMoviesSeenAction } from '@/lib/actions/movies/mark-movies-seen';
import { runAction } from '@/lib/run-action';
import { cn } from '@/lib/utils';

interface SeenSelection {
  selecting: boolean;
  /** Loaded, unseen movies. Only these can be picked. */
  selectable: Set<number>;
  picked: number[];
  /** This session is saving, so its picks are frozen. */
  saving: boolean;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  start: () => void;
  leave: () => void;
  toggle: (movieId: number) => void;
}

const SeenSelectionContext = createContext<SeenSelection | null>(null);

/** False outside a provider. */
export function useSeenSelecting() {
  return useContext(SeenSelectionContext)?.selecting ?? false;
}

/**
 * Selection mode of a movie grid, to mark several movies as seen at once.
 * `movies` are the ones loaded on screen.
 */
export function SeenSelectionProvider({
  movies,
  children,
}: {
  movies: { id: number; seen: boolean }[];
  children: React.ReactNode;
}) {
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [, startTransition] = useTransition();
  // Bumped on every entry and exit, so a late save leaves a newer one alone.
  const sessionRef = useRef(0);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const selectable = new Set(movies.filter((m) => !m.seen).map((m) => m.id));
  // Forget picks that left the screen (another page) or are seen by now, so
  // they don't come back picked.
  const selected = picked.filter((id) => selectable.has(id));
  if (selected.length !== picked.length) setPicked(selected);

  const start = () => {
    sessionRef.current += 1;
    setSaving(false);
    setSelecting(true);
  };

  const leave = () => {
    sessionRef.current += 1;
    setSaving(false);
    setSelecting(false);
    setPicked([]);
    // Without `preventScroll`, leaving from the bar would jump to the top.
    buttonRef.current?.focus({ preventScroll: true });
  };

  const toggle = (movieId: number) => {
    if (saving) return;
    setPicked((ids) =>
      ids.includes(movieId)
        ? ids.filter((id) => id !== movieId)
        : [...ids, movieId]
    );
  };

  const selectAll = () => {
    if (!saving) setPicked([...selectable]);
  };

  const save = () => {
    if (saving || selected.length === 0) return;
    const movieIds = selected;
    const session = sessionRef.current;
    // Outside the transition, which would hold it back until the save ends.
    setSaving(true);
    startTransition(async () => {
      const result = await runAction(markMoviesSeenAction({ movieIds }), {
        success:
          movieIds.length === 1
            ? 'Marcaste 1 película como vista'
            : `Marcaste ${movieIds.length} películas como vistas`,
      });
      if (sessionRef.current !== session) return;
      if (result) leave();
      else setSaving(false);
    });
  };

  const onEscape = useEffectEvent((e: KeyboardEvent) => {
    // A dialog or popover on top takes its own Escape first.
    if (e.key === 'Escape' && !e.defaultPrevented) leave();
  });

  useEffect(() => {
    if (!selecting) return;
    const listener = (e: KeyboardEvent) => onEscape(e);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [selecting]);

  return (
    <SeenSelectionContext
      value={{
        selecting,
        selectable,
        picked: selected,
        saving,
        buttonRef,
        start,
        leave,
        toggle,
      }}
    >
      {children}
      {selecting && movies.length > 0 && (
        <>
          {/* Room so the bar never hides the last row */}
          <div aria-hidden className="h-32" />
          {/* In `body`: a transformed ancestor would break `fixed` */}
          {createPortal(
            <div
              role="region"
              aria-label="Selección de películas"
              // Above the mobile tab bar (56px + border) below `lg`.
              className="fixed inset-x-3 bottom-[calc(57px+0.5rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto flex max-w-2xl flex-wrap items-center justify-end gap-2 rounded-sm border border-border bg-zinc-950 p-3 shadow-2xl lg:bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]"
            >
              <p
                aria-live="polite"
                className="mr-auto text-sm font-semibold tabular-nums text-foreground"
              >
                {selected.length === 1
                  ? '1 seleccionada'
                  : `${selected.length} seleccionadas`}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-10 aria-disabled:pointer-events-none aria-disabled:opacity-50"
                aria-disabled={saving || undefined}
                onClick={selectAll}
              >
                Seleccionar todas
              </Button>
              <Button type="button" variant="ghost" className="min-h-10" onClick={leave}>
                Cancelar
              </Button>
              <Button
                type="button"
                // Not `disabled`: focus must survive a failed save.
                className="min-h-10 aria-disabled:pointer-events-none aria-disabled:opacity-50"
                aria-disabled={selected.length === 0 || saving || undefined}
                onClick={save}
              >
                {saving && <Loader2 className="animate-spin" aria-hidden />}
                Marcar como vistas
              </Button>
            </div>,
            document.body
          )}
        </>
      )}
    </SeenSelectionContext>
  );
}

/** Enters and leaves the selection mode. Needs a provider. */
export function SeenSelectionButton() {
  const selection = useContext(SeenSelectionContext);
  if (!selection) return null;
  const { selecting, selectable, buttonRef, start, leave } = selection;
  // `aria-disabled`, not `disabled`: focus comes back here after saving, maybe
  // with nothing left to pick.
  const disabled = !selecting && selectable.size === 0;

  return (
    <Button
      ref={buttonRef}
      type="button"
      variant="outline"
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (selecting) leave();
        else if (!disabled) start();
      }}
      className="shrink-0 aria-disabled:cursor-default aria-disabled:opacity-50"
    >
      <ListChecks aria-hidden />
      {selecting ? 'Cancelar' : 'Seleccionar'}
    </Button>
  );
}

/**
 * Wraps a movie card. While selecting, the card is inert under a button that
 * picks it. The wrappers are `display: contents` otherwise, and stay mounted in
 * both modes so the card is never remounted.
 */
export function SelectableCard({
  movieId,
  title,
  children,
}: {
  movieId: number;
  title: string;
  children: React.ReactNode;
}) {
  const selection = useContext(SeenSelectionContext);
  const selecting = selection?.selecting ?? false;
  const selectable = selection?.selectable.has(movieId) ?? false;
  const picked = selection?.picked.includes(movieId) ?? false;
  const saving = selection?.saving ?? false;

  return (
    <div className={selecting ? 'relative h-full' : 'contents'}>
      <div
        inert={selecting}
        className={
          selecting
            ? cn('h-full', !selectable && 'opacity-40')
            : 'contents'
        }
      >
        {children}
      </div>
      {selecting && !selectable && (
        <span className="sr-only">{title}: ya vista</span>
      )}
      {selecting && selectable && (
        <button
          type="button"
          aria-pressed={picked}
          aria-label={title}
          aria-disabled={saving || undefined}
          onClick={() => selection?.toggle(movieId)}
          className={cn(
            'absolute inset-0 z-30 cursor-pointer rounded-sm aria-disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
            picked && 'bg-primary/10 ring-2 ring-primary'
          )}
        >
          {/* Same corner as the eye, which it covers */}
          <span
            aria-hidden
            className={cn(
              'absolute right-2 top-2 flex size-8 items-center justify-center rounded-full border-2 shadow-sm',
              picked
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-white/70 bg-background'
            )}
          >
            {picked && <Check className="size-4" strokeWidth={3} />}
          </span>
        </button>
      )}
    </div>
  );
}
