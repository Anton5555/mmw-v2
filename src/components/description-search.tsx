'use client';

import { useEffect, useRef, useTransition } from 'react';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { ActionResult } from '@/lib/errors';
import { runAction } from '@/lib/run-action';
import { cn } from '@/lib/utils';

/** The title boxes that also take a description (MAM and lists). */

export const DESCRIPTION_PLACEHOLDER = 'Título, o qué tenés ganas de ver';

/**
 * The filters a late answer must not replace. Not the title: the box is read-only
 * meanwhile, and its write to the URL is throttled.
 */
const filtersKey = (params: object) =>
  JSON.stringify({ ...params, title: undefined, page: undefined, limit: undefined });

type DescriptionSearchOptions = { onTitle?: () => void; onDescription?: () => void };

/**
 * Reads a text of a title box as a description: what was understood replaces the
 * filters in the URL, and the text leaves it.
 */
export function useDescriptionSearch<Params extends { title: string }, Update>({
  action,
  params,
  setParams,
}: {
  /** `params: null` means that the text is a title. */
  action: (text: string) => Promise<ActionResult<{ params: Update | null }>>;
  params: Params;
  setParams: (update: Update) => unknown;
}) {
  const [isPending, startTransition] = useTransition();
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  });
  // The button can go away while the answer is on its way; a late one must not
  // replace what the member did meanwhile.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const search = (text: string, { onTitle, onDescription }: DescriptionSearchOptions = {}) => {
    if (isPending || !text.trim()) return;
    startTransition(async () => {
      const result = await runAction(action(text));
      if (!result || !mounted.current) return;
      // The member moved on: picked a filter, or cleared the search.
      const cleared = params.title !== '' && latest.current.title === '';
      if (cleared || filtersKey(latest.current) !== filtersKey(params)) return;
      if (!result.params) return onTitle?.();
      // Also replaces a title write that the throttle has not sent yet.
      void setParams(result.params);
      onDescription?.();
    });
  };

  return { search, isPending };
}

/** What a title box gains when it also takes a description. */
export type DescriptionBox = Pick<
  React.ComponentProps<'input'>,
  'onKeyDown' | 'readOnly' | 'enterKeyHint' | 'aria-busy'
>;

export function descriptionBoxProps({
  search,
  isPending,
  onTrimmedTitle,
  onDescription,
}: {
  search: (text: string, options: DescriptionSearchOptions) => void;
  isPending: boolean;
  /** A title with spaces around it: the box filters by the trimmed one. */
  onTrimmedTitle: (title: string) => void;
  onDescription: () => void;
}): DescriptionBox {
  return {
    enterKeyHint: 'search',
    readOnly: isPending,
    'aria-busy': isPending,
    onKeyDown: (event) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      event.preventDefault();
      const text = event.currentTarget.value;
      search(text, {
        // A title: the box keeps filtering by it.
        onTitle: () => {
          if (text !== text.trim()) onTrimmedTitle(text.trim());
        },
        onDescription,
      });
    },
  };
}

/**
 * Shown before any text can leave the app. It does not say "No se guarda", as on
 * ¿Qué veo hoy?: here the box also filters by title, and that goes in the URL.
 */
export function DescriptionPrivacyNote({ id, className }: { id?: string; className?: string }) {
  return (
    <p id={id} className={cn('text-xs text-zinc-400', className)}>
      Si buscás por descripción y no alcanza con nuestro buscador, el texto se procesa con
      Cloudflare.
    </p>
  );
}

/** Offered when no title matches. */
export function DescriptionButton({
  text,
  showPrivacyNote,
  search,
  isPending,
}: {
  text: string;
  showPrivacyNote: boolean;
  search: (text: string, options: DescriptionSearchOptions) => void;
  isPending: boolean;
}) {
  return (
    <div className="mx-auto mt-4 flex max-w-md flex-col items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={isPending}
        aria-describedby={showPrivacyNote ? 'descripcion-privacidad' : undefined}
        onClick={() =>
          search(text, {
            // The result is empty, so other filters hide the movies with that title.
            onTitle: () =>
              void toast.info('Hay películas con ese título. Sacá los otros filtros para verlas.'),
          })
        }
        className="h-auto max-w-full whitespace-normal py-2 pointer-coarse:min-h-11"
      >
        {isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
        <span className="min-w-0 break-words">Buscar «{text}» como descripción</span>
      </Button>
      <p role="status" className="sr-only">
        {isPending ? 'Buscando…' : ''}
      </p>
      {/* From `md` up the note under the search bar is already on screen. */}
      {showPrivacyNote && (
        <DescriptionPrivacyNote id="descripcion-privacidad" className="md:hidden" />
      )}
    </div>
  );
}
