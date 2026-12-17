'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import * as Sentry from '@sentry/nextjs';
import { CONNECTION_ERROR, runAction } from '@/lib/run-action';
import { Film, Loader2, Lock, Search, Ticket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  addBonusNominationAction,
  lookupBonusCandidateAction,
  searchBonusCandidatesAction,
} from '@/lib/actions/imdb-lta/bonus-nomination';
import type { BonusCandidate } from '@/lib/api/imdb-lta-bonus';
import { posterSrc } from '@/lib/poster-src';

type BonusMovieClient = {
  id: number;
  title: string;
  originalTitle: string;
  releaseDate: string;
  posterUrl: string;
  imdbId: string;
};

type BonusNominationPanelProps =
  | { mode: 'pick'; endsAt: string }
  | { mode: 'locked'; movie: BonusMovieClient }
  | { mode: 'expired' };

function releaseYear(date: string | Date) {
  const year = new Date(date).getFullYear();
  return Number.isFinite(year) ? year : null;
}

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function Poster({ posterUrl, title }: { posterUrl: string; title: string }) {
  const src = posterSrc(posterUrl);
  return (
    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-zinc-800">
      {src ? (
        <Image
          src={src}
          alt={title}
          fill
          className="object-cover"
          sizes="40px"
          unoptimized
        />
      ) : (
        <Film className="m-auto mt-3.5 h-4 w-4 text-zinc-600" />
      )}
    </div>
  );
}

export function BonusNominationPanel(props: BonusNominationPanelProps) {
  if (props.mode === 'locked') {
    const year = releaseYear(props.movie.releaseDate);
    return (
      <section className="mb-6 rounded-2xl border border-emerald-500/25 bg-emerald-950/30 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Lock className="h-4 w-4 text-emerald-400" />
          <p className="text-xs font-black uppercase tracking-widest text-emerald-400">
            Tu película extra
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Poster posterUrl={props.movie.posterUrl} title={props.movie.title} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold uppercase text-zinc-100">
              {props.movie.title}
              {year ? (
                <span className="font-mono font-normal text-zinc-500">
                  {' '}
                  ({year})
                </span>
              ) : null}
            </p>
            <p className="text-xs text-zinc-400">
              Ya está en el pool. Va a salir en algún lote próximo.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (props.mode === 'expired') {
    return (
      <p className="mb-6 rounded-2xl border border-border bg-zinc-950/60 px-4 py-3 text-sm text-zinc-400">
        Se terminó el plazo de la nominación extra.
      </p>
    );
  }

  return <BonusPicker endsAt={props.endsAt} />;
}

function BonusPicker({ endsAt }: { endsAt: string }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<BonusCandidate[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [confirming, setConfirming] = useState<BonusCandidate | null>(null);
  const [isLookingUp, startLookup] = useTransition();
  const [isSaving, startSave] = useTransition();
  const searchReqId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;

    const id = ++searchReqId.current;
    const t = setTimeout(async () => {
      setIsSearching(true);
      try {
        const found = await searchBonusCandidatesAction(q);
        // Typeahead: a failed search just shows no suggestions.
        if (searchReqId.current === id) {
          setResults(found.ok ? found.candidates : []);
          setMessage(null);
        }
      } catch (error) {
        Sentry.captureException(error);
        if (searchReqId.current === id) setResults([]);
      } finally {
        if (searchReqId.current === id) setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(t);
  }, [query]);

  const handleLookup = () => {
    const q = query.trim();
    if (!q) return;
    searchReqId.current += 1; // drop any in-flight typeahead response
    startLookup(async () => {
      try {
        const response = await lookupBonusCandidateAction(q);
        if (!response.ok) {
          setMessage(response.error);
          return;
        }
        const result = response.lookup;
        if (result.status === 'found') {
          setResults([result.movie]);
          setMessage(null);
          if (!result.movie.alreadyNominated) setConfirming(result.movie);
        } else if (result.status === 'multiple') {
          setResults(result.movies);
          setMessage(null);
        } else {
          setResults([]);
          setMessage(result.message);
        }
      } catch (error) {
        Sentry.captureException(error);
        setMessage(CONNECTION_ERROR);
      } finally {
        setIsSearching(false);
      }
    });
  };

  const handleConfirm = () => {
    const movie = confirming;
    if (!movie) return;
    startSave(async () => {
      const result = await runAction(addBonusNominationAction(movie.id));
      if (result) {
        toast.success(`Sumaste ${result.title} al pool`);
        router.refresh();
      }
      setConfirming(null);
    });
  };

  const showResults = query.trim().length >= 2;

  return (
    <section className="mb-6 rounded-2xl border border-yellow-500/30 bg-yellow-950/20 p-4">
      <div className="mb-2 flex items-center gap-2">
        <Ticket className="h-4 w-4 text-yellow-400" />
        <p className="text-xs font-black uppercase tracking-widest text-yellow-400">
          Nominación extra
        </p>
      </div>
      <p className="mb-3 text-sm text-yellow-100/90">
        Podés sumar <span className="font-bold">una</span> película más al
        pool, hasta el {formatWhen(endsAt)}. Tiene que ser una que nadie haya
        nominado. Una vez que la elegís, queda fija: no se puede cambiar.
      </p>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length < 2) {
              searchReqId.current += 1;
              setResults([]);
              setIsSearching(false);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleLookup();
            }
          }}
          placeholder="Nombre o ID de IMDb (tt0068646)"
          aria-label="Buscar tu película extra"
          disabled={isSaving}
          className="border-border bg-zinc-950 pl-10 font-mono text-sm"
        />
      </div>
      <p className="mt-1.5 text-[11px] text-zinc-500">
        Si no aparece por nombre, pegá el ID de IMDb y apretá Enter.
      </p>

      {(isSearching || isLookingUp) && (
        <div className="mt-3 flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-yellow-500" />
          Buscando…
        </div>
      )}

      {message && <p className="mt-3 text-sm text-zinc-400">{message}</p>}

      {showResults && results.length > 0 && (
        <ul className="mt-3 space-y-1">
          {results.map((movie) => {
            const year = releaseYear(movie.releaseDate);
            return (
              <li key={movie.id}>
                <button
                  type="button"
                  disabled={movie.alreadyNominated || isSaving}
                  onClick={() => setConfirming(movie)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg border border-transparent p-2 text-left transition',
                    movie.alreadyNominated
                      ? 'cursor-not-allowed opacity-50'
                      : 'hover:border-yellow-500/40 hover:bg-zinc-900'
                  )}
                >
                  <Poster posterUrl={movie.posterUrl} title={movie.title} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold uppercase">
                      {movie.title}
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {movie.originalTitle}
                      {year ? ` · ${year}` : ''}
                    </p>
                  </div>
                  {movie.alreadyNominated && (
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      Ya está en el pool
                    </Badge>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {showResults &&
        !isSearching &&
        !isLookingUp &&
        !message &&
        results.length === 0 && (
          <p className="mt-3 text-sm text-zinc-500">
            Sin resultados en nuestra base.
          </p>
        )}

      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !isSaving) setConfirming(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Sumás {confirming?.title}?</DialogTitle>
            <DialogDescription>
              Es tu única película extra. Una vez que la confirmás no se puede
              cambiar ni sacar.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => setConfirming(null)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={isSaving} onClick={handleConfirm}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
