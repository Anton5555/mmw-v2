'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AppImage } from '@/components/ui/app-image';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  previewOscarEditionAction,
  saveOscarEditionAction,
  type OscarEditionPreview,
} from '@/lib/actions/oscars/edition-setup';

export function OscarEditionSetup({ defaultYear }: { defaultYear: number }) {
  const router = useRouter();
  const [year, setYear] = useState(String(defaultYear));
  const [ceremonyLocal, setCeremonyLocal] = useState('');
  const [json, setJson] = useState('');
  const [preview, setPreview] = useState<OscarEditionPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const draft = () => ({ year: Number(year), ceremonyLocal, json });

  // Any edit invalidates the preview: Guardar only works on what was previewed.
  const edit = (apply: () => void) => {
    apply();
    setPreview(null);
    setError(null);
  };

  const runPreview = () => {
    startTransition(async () => {
      const result = await previewOscarEditionAction(draft());
      if (!result.ok) {
        setPreview(null);
        setError(result.error);
        return;
      }
      setError(null);
      setPreview(result.preview);
    });
  };

  const save = () => {
    startTransition(async () => {
      const result = await saveOscarEditionAction(draft());
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(
        'Edición guardada. Queda inactiva hasta que la actives desde la lista de ediciones.'
      );
      setPreview(null);
      setJson('');
      router.refresh();
    });
  };

  return (
    <div className="space-y-4 rounded-xl border border-border/60 bg-card/50 p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          Año de la edición
          <Input
            type="number"
            inputMode="numeric"
            value={year}
            onChange={(e) => edit(() => setYear(e.target.value))}
            disabled={isPending}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          Ceremonia (hora de Argentina, opcional; si dejás vacío al reemplazar un año, se mantiene la fecha actual)
          <Input
            type="datetime-local"
            value={ceremonyLocal}
            onChange={(e) => edit(() => setCeremonyLocal(e.target.value))}
            disabled={isPending}
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        JSON con categorías y nominados
        <Textarea
          value={json}
          onChange={(e) => edit(() => setJson(e.target.value))}
          disabled={isPending}
          rows={10}
          spellCheck={false}
          placeholder='{ "oscars_year": 2027, "categories": [ { "category": "Best Picture", "nominees": [ { "nominee": "…", "imdb_id": "tt…" } ] } ] }'
          className="font-mono text-xs"
        />
      </label>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={runPreview} disabled={isPending || !json.trim()}>
          {isPending && !preview ? 'Buscando películas…' : 'Vista previa'}
        </Button>
        {preview && (
          <Button onClick={save} disabled={isPending}>
            {preview.mode === 'replace' ? 'Reemplazar y guardar' : 'Guardar'}
          </Button>
        )}
      </div>

      {preview && <PreviewList preview={preview} />}
    </div>
  );
}

function PreviewList({ preview }: { preview: OscarEditionPreview }) {
  const nomineeCount = preview.categories.reduce((sum, c) => sum + c.nominees.length, 0);

  return (
    <div className="space-y-4">
      <p className="text-sm">
        {preview.mode === 'replace'
          ? `Ya existe la edición ${preview.year} sin apuestas: se reemplazan sus categorías y nominados. `
          : `Se crea la edición ${preview.year}, inactiva. `}
        {preview.categories.length} categorías, {nomineeCount} nominados.
      </p>
      {preview.unmatchedCount > 0 && (
        <p role="alert" className="text-sm text-yellow-500">
          {preview.unmatchedCount} nominados no encontraron película en TMDB. Se guardan sin
          póster.
        </p>
      )}
      <div className="space-y-4">
        {preview.categories.map((category) => (
          <section key={category.slug}>
            <h4 className="mb-2 font-semibold">
              {category.order}. {category.name}
            </h4>
            <ul className="space-y-1.5">
              {category.nominees.map((nominee, i) => (
                <li key={`${nominee.name}-${i}`} className="flex items-center gap-3 text-sm">
                  {nominee.movie?.posterUrl ? (
                    <AppImage
                      src={nominee.movie.posterUrl}
                      alt=""
                      width={24}
                      height={36}
                      className="h-9 w-6 shrink-0 rounded-sm object-cover"
                    />
                  ) : (
                    <span className="h-9 w-6 shrink-0 rounded-sm bg-muted" aria-hidden />
                  )}
                  <span className="min-w-0">
                    <span className="font-medium">{nominee.name}</span>
                    {nominee.filmTitle && nominee.filmTitle !== nominee.name && (
                      <span className="text-muted-foreground"> · {nominee.filmTitle}</span>
                    )}
                    <span className="block text-xs text-muted-foreground">
                      {nominee.movie
                        ? `Película: ${nominee.movie.title}`
                        : nominee.movieImdbId
                          ? `Sin coincidencia en TMDB (${nominee.movieImdbId})`
                          : 'Sin película asociada'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
