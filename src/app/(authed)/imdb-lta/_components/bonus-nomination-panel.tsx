'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { AppImage } from '@/components/ui/app-image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import * as Sentry from '@sentry/nextjs';
import { CONNECTION_ERROR, runAction } from '@/lib/run-action';
import { releaseYear } from '@/lib/utils/release-year';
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
import { importTmdbMovieAction } from '@/lib/actions/movies/import-tmdb-movie';
import { searchTmdbMoviesAction } from '@/lib/actions/movies/search-tmdb';
import type { BonusCandidate } from '@/lib/api/imdb-lta-bonus';
import type { TmdbSearchResult } from '@/lib/api/movies';
import { posterSrc } from '@/lib/poster-src';
import { distinctOriginalTitle } from '@/lib/original-title';
import { IMDB_ID_REGEX } from '@/lib/validations/imdb-lta';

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

type TmdbStatus = 'idle' | 'searching' | 'done' | 'error';

const TMDB_MIN_CHARS = 3;

/** An IMDb id is looked up by id, never searched by name. */
function canSearchTmdbFor(q: string) {
  return q.length >= TMDB_MIN_CHARS && !IMDB_ID_REGEX.test(q);
}

/** TMDB name search; `null` when it failed. */
async function fetchTmdbResults(q: string): Promise<TmdbSearchResult[] | null> {
  try {
    const res = await searchTmdbMoviesAction(q);
    return res.ok ? res.results : null;
  } catch (error) {
    Sentry.captureException(error);
    return null;
  }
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
  const src = posterSrc(posterUrl, 'w185');
  return (
    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-zinc-800">
      {src ? (
        <AppImage
          src={src}
          alt={title}
          fill
          className="object-cover"
          sizes="40px"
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
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [tmdbStatus, setTmdbStatus] = useState<TmdbStatus>('idle');
  const [pendingTmdbId, setPendingTmdbId] = useState<number | null>(null);
  const searchReqId = useRef(0);

  const runTmdbSearch = async (q: string, id: number) => {
    setMessage(null);
    setTmdbStatus('searching');
    setTmdbResults([]);
    const found = await fetchTmdbResults(q);
    if (searchReqId.current !== id) return;
    setTmdbResults(found ?? []);
    setTmdbStatus(found ? 'done' : 'error');
  };

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;

    const id = ++searchReqId.current;
    const t = setTimeout(async () => {
      // Enter took over before the debounce fired.
      if (searchReqId.current !== id) return;
      setIsSearching(true);
      try {
        const found = await searchBonusCandidatesAction(q);
        if (searchReqId.current === id) {
          setResults(found.ok ? found.candidates : []);
          setMessage(found.ok ? null : found.error);
          if (
            found.ok &&
            found.candidates.length === 0 &&
            canSearchTmdbFor(q)
          ) {
            setTmdbStatus('searching');
            setTmdbResults([]);
            void fetchTmdbResults(q).then((tmdb) => {
              if (searchReqId.current !== id) return;
              setTmdbResults(tmdb ?? []);
              setTmdbStatus(tmdb ? 'done' : 'error');
            });
          }
        }
      } catch (error) {
        Sentry.captureException(error);
        if (searchReqId.current === id) {
          setResults([]);
          setMessage('No se pudo buscar. Probá de nuevo.');
        }
      } finally {
        if (searchReqId.current === id) setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(t);
  }, [query]);

  const handleLookup = () => {
    const q = query.trim();
    if (!q || pendingTmdbId !== null) return;
    // A second Enter while TMDB is searching must not cancel it.
    if (tmdbStatus === 'searching') return;
    const id = ++searchReqId.current; // drop any in-flight typeahead response
    startLookup(async () => {
      try {
        const response = await lookupBonusCandidateAction(q);
        if (searchReqId.current !== id) return;
        if (!response.ok) {
          setMessage(response.error);
          return;
        }
        const result = response.lookup;
        if (result.status === 'need_imdb_id' && canSearchTmdbFor(q)) {
          setResults([]);
          setMessage(null);
          void runTmdbSearch(q, id);
          return;
        }
        setTmdbResults([]);
        setTmdbStatus('idle');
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
        if (searchReqId.current === id) setMessage(CONNECTION_ERROR);
      } finally {
        if (searchReqId.current === id) setIsSearching(false);
      }
    });
  };

  /** Imports the movie, then asks whether it is still free to nominate. */
  const selectTmdb = async (result: TmdbSearchResult) => {
    if (pendingTmdbId !== null) return;
    const id = searchReqId.current;
    setPendingTmdbId(result.tmdbId);
    try {
      const imported = await importTmdbMovieAction(result.tmdbId);
      // The member moved on: never open the dialog for an older query.
      if (searchReqId.current !== id) return;
      if (!imported.ok) {
        toast.error(imported.error);
        return;
      }
      const response = await lookupBonusCandidateAction(imported.movie.imdbId);
      if (searchReqId.current !== id) return;
      if (!response.ok) {
        toast.error(response.error);
        return;
      }
      const { lookup } = response;
      if (lookup.status !== 'found') {
        toast.error(
          lookup.status === 'multiple'
            ? 'No pudimos buscar esa película. Probá de nuevo.'
            : lookup.message
        );
        return;
      }
      if (lookup.movie.alreadyNominated) {
        setResults([lookup.movie]);
        setMessage(null);
        setTmdbResults([]);
        setTmdbStatus('idle');
      } else {
        setConfirming(lookup.movie);
      }
    } catch (error) {
      Sentry.captureException(error);
      if (searchReqId.current === id) toast.error(CONNECTION_ERROR);
    } finally {
      setPendingTmdbId(null);
    }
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

  const trimmed = query.trim();
  const showResults = trimmed.length >= 2;
  const isImporting = pendingTmdbId !== null;
  const showTmdbPrompt =
    canSearchTmdbFor(trimmed) &&
    !isSearching &&
    !isLookingUp &&
    ((results.length > 0 && tmdbStatus === 'idle') || tmdbStatus === 'error');
  // Hide TMDB results that are already listed above from our database.
  const shownTmdbIds = new Set(results.map((movie) => movie.tmdbId));
  const visibleTmdbResults = tmdbResults.filter(
    (result) => !shownTmdbIds.has(result.tmdbId)
  );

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
            setMessage(null);
            setTmdbResults([]);
            setTmdbStatus('idle');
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
            const meta = [distinctOriginalTitle(movie), year]
              .filter(Boolean)
              .join(' · ');
            return (
              <li key={movie.id}>
                <button
                  type="button"
                  disabled={
                    movie.alreadyNominated ||
                    isSaving ||
                    isImporting ||
                    isLookingUp
                  }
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
                    {meta && (
                      <p className="truncate text-xs text-zinc-500">
                        {meta}
                      </p>
                    )}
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

      {showResults && showTmdbPrompt && (
        <button
          type="button"
          disabled={isSaving}
          onClick={() => void runTmdbSearch(trimmed, searchReqId.current)}
          className="mt-1 flex w-full items-center gap-2 rounded-lg border border-transparent px-2 py-2.5 text-left text-sm text-zinc-400 transition hover:border-yellow-500/40 hover:bg-zinc-900"
        >
          <Search className="h-4 w-4 shrink-0" />
          ¿No está? Buscar en TMDB
        </button>
      )}

      {showResults && tmdbStatus === 'searching' && (
        <div className="mt-3 flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-yellow-500" />
          {results.length === 0
            ? 'No está en nuestra base, buscando en TMDB…'
            : 'Buscando en TMDB…'}
        </div>
      )}

      {showResults && tmdbStatus === 'error' && (
        <p className="mt-3 text-sm text-zinc-400">
          No pudimos buscar en TMDB. Probá de nuevo o pegá el ID de IMDb.
        </p>
      )}

      {showResults &&
        tmdbStatus === 'done' &&
        visibleTmdbResults.length === 0 && (
          <p className="mt-3 text-sm text-zinc-500">
            {results.length > 0
              ? 'TMDB no tiene otras coincidencias. Pegá el ID de IMDb y apretá Enter.'
              : 'Tampoco la encontramos en TMDB. Pegá el ID de IMDb y apretá Enter.'}
          </p>
        )}

      {showResults && visibleTmdbResults.length > 0 && (
        <>
          <p className="mt-3 px-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
            De TMDB
          </p>
          <ul className="mt-1 space-y-1">
            {visibleTmdbResults.map((result) => {
              const year = result.releaseDate
                ? releaseYear(result.releaseDate)
                : null;
              const meta = [distinctOriginalTitle(result), year]
                .filter(Boolean)
                .join(' · ');
              const isPending = pendingTmdbId === result.tmdbId;
              return (
                <li key={result.tmdbId}>
                  <button
                    type="button"
                    disabled={isImporting || isLookingUp || isSaving}
                    onClick={() => void selectTmdb(result)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg border border-transparent p-2 text-left transition hover:border-yellow-500/40 hover:bg-zinc-900',
                      isImporting && !isPending && 'opacity-50'
                    )}
                  >
                    <Poster
                      posterUrl={result.posterUrl}
                      title={result.title}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold uppercase">
                        {result.title}
                      </p>
                      {meta && (
                        <p className="truncate text-xs text-zinc-500">
                          {meta}
                        </p>
                      )}
                    </div>
                    {isPending && (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-yellow-500" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {showResults &&
        !isSearching &&
        !isLookingUp &&
        !message &&
        tmdbStatus === 'idle' &&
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
