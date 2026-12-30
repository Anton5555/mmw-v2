'use client';

import { useState, useTransition } from 'react';
import { Loader2, Search } from 'lucide-react';
import { parseAsArrayOf, parseAsInteger, parseAsString, useQueryStates } from 'nuqs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { searchQueVeoAction } from '@/lib/actions/que-veo/search';
import { runAction } from '@/lib/run-action';

const list = parseAsArrayOf(parseAsString).withDefault([]);

/**
 * "¿Qué tenés ganas de ver?": the words become the filters in the URL, replacing
 * the previous ones. The text itself stays here and never goes in the URL.
 */
export function QueVeoSearch({ showPrivacyNote }: { showPrivacyNote: boolean }) {
  const [text, setText] = useState('');
  const [isPending, startTransition] = useTransition();
  const [, setParams] = useQueryStates(
    {
      genero: list,
      pais: list,
      decada: list,
      duracion: parseAsString,
      tema: list,
      director: parseAsString,
      desde: parseAsInteger,
      hasta: parseAsInteger,
      minutosMin: parseAsInteger,
      minutosMax: parseAsInteger,
      // Back to the first page of every section: the set changes.
      pagina: parseAsInteger,
      paginaListas: parseAsInteger,
      paginaLta: parseAsInteger,
    },
    // `startTransition` keeps the button pending until the new results arrive.
    { shallow: false, scroll: false, history: 'replace', clearOnDefault: true, startTransition }
  );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending || !text.trim()) return;
    startTransition(async () => {
      const result = await runAction(searchQueVeoAction(text));
      if (!result) return;
      await setParams({ ...result.params, pagina: null, paginaListas: null, paginaLta: null });
    });
  };

  return (
    <form role="search" onSubmit={submit} className="max-w-xl space-y-2" aria-busy={isPending}>
      <label htmlFor="que-veo-texto" className="block text-sm text-muted-foreground">
        ¿Qué tenés ganas de ver?
      </label>
      <div className="flex gap-2">
        <Input
          id="que-veo-texto"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={200}
          placeholder="Ej.: una de suspenso española, corta"
          autoComplete="off"
          enterKeyHint="search"
          aria-describedby={showPrivacyNote ? 'que-veo-privacidad' : undefined}
        />
        <Button type="submit" disabled={isPending} className="shrink-0 pointer-coarse:h-11">
          {isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
          Buscar
        </Button>
      </div>
      <p role="status" className="sr-only">
        {isPending ? 'Buscando…' : ''}
      </p>
      {showPrivacyNote && (
        <p id="que-veo-privacidad" className="text-xs text-zinc-500">
          Si no alcanza con nuestro buscador, el texto se procesa con Cloudflare. No se guarda.
        </p>
      )}
    </form>
  );
}
