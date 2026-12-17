'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { AppImage } from '@/components/ui/app-image';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { watchCountryName } from '@/lib/watch-countries';
import { getStreamingProviderOptionsAction } from '@/lib/actions/users/get-streaming-provider-options';
import type { StreamingProviderOption } from '@/lib/api/watch-availability';

const VISIBLE_CHIPS = 12;

interface StreamingProvidersFieldProps {
  country: string;
  /** True when the member never picked a country (we use AR). */
  usingDefaultCountry: boolean;
  value: number[];
  onChange: (ids: number[]) => void;
  /** Tells the form whether the first load finished, so a save cannot wipe saved services. */
  onReadyChange: (ready: boolean) => void;
}

export function StreamingProvidersField({
  country,
  usingDefaultCountry,
  value,
  onChange,
  onReadyChange,
}: StreamingProvidersFieldProps) {
  // Result of the last load, tagged with the country it answers (stale answers are ignored).
  const [loaded, setLoaded] = useState<
    | { country: string; ok: true; options: StreamingProviderOption[] }
    | { country: string; ok: false; error: string }
    | null
  >(null);
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const handleLoaded = useEffectEvent(
    (result: Awaited<ReturnType<typeof getStreamingProviderOptionsAction>>) => {
      if (!result.ok) {
        setLoaded({ country, ok: false, error: result.error });
        return;
      }
      setLoaded({ country, ok: true, options: result.options });
      const offered = new Set(result.options.map((option) => option.id));
      // Only drop ids the country does not offer when the list is complete. If TMDB failed,
      // the list is partial: keep every id (unseen ones are preserved, just not shown).
      const keep = (ids: number[]) =>
        result.tmdbAvailable ? ids.filter((id) => offered.has(id)) : ids;
      if (!hydrated) {
        // First load: start from the saved services, filtered like a country change.
        // Form state outlives the dialog, so the form's country may differ from the saved one.
        setHydrated(true);
        onChange(keep(result.savedIds));
        onReadyChange(true);
      } else {
        // Country changed.
        onChange(keep(value));
      }
    }
  );

  // The field remounts each time the dialog opens: hold "Guardar" until the first load ends.
  const markNotReady = useEffectEvent(() => onReadyChange(false));
  useEffect(() => {
    markNotReady();
  }, []);

  useEffect(() => {
    let cancelled = false;
    getStreamingProviderOptionsAction(country).then((result) => {
      if (!cancelled) handleLoaded(result);
    });
    return () => {
      cancelled = true;
    };
  }, [country]);

  const current = loaded?.country === country ? loaded : null;
  const options = current?.ok ? current.options : null;
  const error = current && !current.ok ? current.error : null;
  const expanded = expandedFor === country;

  const toggle = (id: number) => {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  };

  const shown = options ? (expanded ? options : options.slice(0, VISIBLE_CHIPS)) : [];

  return (
    <div className="space-y-2">
      <p className="text-xs font-black uppercase tracking-widest text-zinc-500">
        Mis servicios
      </p>
      <p className="text-xs text-zinc-600">
        Elegí los servicios que tenés. Los usamos en ¿Qué veo hoy? y en el filtro de MAM.
      </p>
      {usingDefaultCountry && (
        <p className="text-xs text-zinc-500">
          Usamos {watchCountryName(country)}. Si vivís en otro país, cambialo arriba.
        </p>
      )}

      {error ? (
        <p role="alert" className="text-xs text-red-400">
          {error} Cerrá y volvé a abrir tu perfil.
        </p>
      ) : options === null ? (
        <Loader2 className="size-4 animate-spin text-zinc-600" aria-label="Cargando servicios" />
      ) : options.length === 0 ? (
        <p className="text-xs text-zinc-500">
          Todavía no tenemos datos de servicios para {watchCountryName(country)}.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {shown.map((option) => {
              const selected = value.includes(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  title={option.name}
                  onClick={() => toggle(option.id)}
                  className={cn(
                    'relative size-11 overflow-hidden rounded-lg border-2 transition-[border-color,opacity] duration-150',
                    selected
                      ? 'border-yellow-500'
                      : 'border-transparent opacity-60 hover:opacity-100'
                  )}
                >
                  {option.logoPath ? (
                    <AppImage
                      src={`https://image.tmdb.org/t/p/w92${option.logoPath}`}
                      alt={option.name}
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center bg-zinc-800 px-1 text-center text-[9px] leading-tight text-zinc-300">
                      {option.name}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {options.length > VISIBLE_CHIPS && !expanded && (
            <button
              type="button"
              onClick={() => setExpandedFor(country)}
              className="text-xs text-yellow-500 hover:text-yellow-400"
            >
              Ver todos los servicios ({options.length})
            </button>
          )}
        </>
      )}
    </div>
  );
}
