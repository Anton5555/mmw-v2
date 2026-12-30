'use client';

import { useEffect, useRef, useTransition } from 'react';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { searchMamAction } from '@/lib/actions/mam/search';
import { useMamMoviesParams } from '@/lib/hooks/useMamMoviesParams';
import { runAction } from '@/lib/run-action';
import { cn } from '@/lib/utils';

/**
 * The filters a late answer must not replace. Not the title: the box is read-only
 * meanwhile, and its write to the URL is throttled.
 */
const filtersKey = (params: ReturnType<typeof useMamMoviesParams>['params']) =>
  JSON.stringify({ ...params, title: undefined, page: undefined, limit: undefined });

/**
 * Reads a text of the MAM box as a description: what was understood replaces the
 * filters in the URL, and the text leaves it.
 */
export function useMamDescriptionSearch() {
  const [isPending, startTransition] = useTransition();
  const { params, setParams } = useMamMoviesParams();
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

  const search = (
    text: string,
    { onTitle, onDescription }: { onTitle?: () => void; onDescription?: () => void } = {}
  ) => {
    if (isPending || !text.trim()) return;
    startTransition(async () => {
      const result = await runAction(searchMamAction(text));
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

/**
 * Shown before any text can leave the app. It does not say "No se guarda", as on
 * ¿Qué veo hoy?: here the box also filters by title, and that goes in the URL.
 */
export function MamPrivacyNote({ id, className }: { id?: string; className?: string }) {
  return (
    <p id={id} className={cn('text-xs text-zinc-400', className)}>
      Si buscás por descripción y no alcanza con nuestro buscador, el texto se procesa con
      Cloudflare.
    </p>
  );
}

/** Offered when no title matches. */
export function MamDescriptionButton({
  text,
  showPrivacyNote,
}: {
  text: string;
  showPrivacyNote: boolean;
}) {
  const { search, isPending } = useMamDescriptionSearch();

  return (
    <div className="mx-auto mt-4 flex max-w-md flex-col items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={isPending}
        aria-describedby={showPrivacyNote ? 'mam-privacidad' : undefined}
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
      {showPrivacyNote && <MamPrivacyNote id="mam-privacidad" className="md:hidden" />}
    </div>
  );
}
