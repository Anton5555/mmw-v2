'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { AppImage } from '@/components/ui/app-image';
import { toast } from 'sonner';
import * as Sentry from '@sentry/nextjs';
import { Film, Loader2, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { lookupMovieAction } from '@/lib/actions/imdb-lta/lookup-movie';
import { searchNominationsAction } from '@/lib/actions/imdb-lta/search-nominations';
import { importTmdbMovieAction } from '@/lib/actions/movies/import-tmdb-movie';
import { searchTmdbMoviesAction } from '@/lib/actions/movies/search-tmdb';
import type { MovieCardData, TmdbSearchResult } from '@/lib/api/movies';
import type { ActionResult } from '@/lib/errors';
import { CONNECTION_ERROR } from '@/lib/run-action';
import { releaseYear } from '@/lib/utils/release-year';
import { posterSrc } from '@/lib/poster-src';
import { distinctOriginalTitle } from '@/lib/original-title';
import { IMDB_ID_REGEX } from '@/lib/validations/imdb-lta';

type MovieSearchProps = {
  /** Called with the movie the user picked (suggestion click, Enter, or IMDb id lookup). */
  onSelect: (
    movie: MovieCardData
  ) => Promise<ActionResult | void> | ActionResult | void;
  /** Movie ids already in the target: shown as "Ya está en la lista" and not selectable. */
  excludedIds?: number[];
  disabled?: boolean;
  placeholder?: string;
};

type TmdbStatus = 'idle' | 'searching' | 'done' | 'error';

type Option =
  | { kind: 'db'; movie: MovieCardData }
  | { kind: 'tmdb'; result: TmdbSearchResult }
  | { kind: 'tmdb-search' };

const TMDB_MIN_CHARS = 3;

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

/**
 * Typeahead over the movies we already have (DB first). When the DB has no
 * match, it searches TMDB by name on its own; otherwise a last row ("¿No está?
 * Buscar en TMDB") does it on demand. A TMDB result is imported only when
 * picked. Enter with an IMDb id falls back to `lookupMovieAction`, which can
 * import from TMDB by id.
 */
export function MovieSearch({
  onSelect,
  excludedIds = [],
  disabled = false,
  placeholder = 'Nombre o ID de IMDb (tt0068646)',
}: MovieSearchProps) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<MovieCardData[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isLookingUp, startLookup] = useTransition();
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [tmdbStatus, setTmdbStatus] = useState<TmdbStatus>('idle');
  const [pendingTmdbId, setPendingTmdbId] = useState<number | null>(null);
  const reqId = useRef(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const trimmed = query.trim();
  const showPanel = isOpen && !disabled && trimmed.length >= 2;
  const canSearchTmdb =
    trimmed.length >= TMDB_MIN_CHARS && !IMDB_ID_REGEX.test(trimmed);

  const showTmdbPrompt =
    canSearchTmdb &&
    !isSearching &&
    ((suggestions.length > 0 && tmdbStatus === 'idle') ||
      tmdbStatus === 'error');
  // Hide TMDB results that are already listed above from our database.
  const shownTmdbIds = new Set(suggestions.map((m) => m.tmdbId));
  const visibleTmdbResults = tmdbResults.filter(
    (r) => !shownTmdbIds.has(r.tmdbId)
  );
  const options: Option[] = [
    ...suggestions.map((movie): Option => ({ kind: 'db', movie })),
    ...(showTmdbPrompt ? [{ kind: 'tmdb-search' } as const] : []),
    ...visibleTmdbResults.map((result): Option => ({ kind: 'tmdb', result })),
  ];

  const runTmdbSearch = async (q: string, id: number) => {
    setTmdbStatus('searching');
    setTmdbResults([]);
    const results = await fetchTmdbResults(q);
    if (reqId.current !== id) return;
    if (results) {
      setTmdbResults(results);
      setTmdbStatus('done');
    } else {
      // Keep results and the retry row from showing together (keyboard order).
      setTmdbResults([]);
      setTmdbStatus('error');
    }
  };

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || disabled) return;

    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setIsSearching(true);
      setIsOpen(true);
      try {
        const response = await searchNominationsAction(q);
        // Typeahead: a failed search just shows no suggestions.
        const results = response.ok ? response.movies : [];
        if (reqId.current === id) {
          setSuggestions(results);
          if (
            results.length === 0 &&
            q.length >= TMDB_MIN_CHARS &&
            !IMDB_ID_REGEX.test(q)
          ) {
            setTmdbStatus('searching');
            setTmdbResults([]);
            void fetchTmdbResults(q).then((tmdb) => {
              if (reqId.current !== id) return;
              setTmdbResults(tmdb ?? []);
              setTmdbStatus(tmdb ? 'done' : 'error');
            });
          }
        }
      } catch (error) {
        Sentry.captureException(error);
        if (reqId.current === id) setSuggestions([]);
      } finally {
        if (reqId.current === id) setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(t);
  }, [query, disabled]);

  useEffect(() => {
    return () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    };
  }, []);

  const closePanel = () => {
    setIsOpen(false);
    setHighlightIndex(-1);
  };

  const reset = () => {
    reqId.current += 1; // drop any in-flight response
    setQuery('');
    setSuggestions([]);
    setTmdbResults([]);
    setTmdbStatus('idle');
    setIsSearching(false);
    setMessage(null);
    closePanel();
  };

  const select = async (movie: MovieCardData, fromTmdbImport = false) => {
    // A TMDB import is in flight: ignore other picks so onSelect can't fire twice.
    if (pendingTmdbId !== null && !fromTmdbImport) return;
    if (excludedIds.includes(movie.id)) {
      toast.error('Esta película ya está en la lista');
      return;
    }
    setPendingId(movie.id);
    closePanel();
    try {
      const result = await onSelect(movie);
      if (result && !result.ok) {
        toast.error(result.error);
        return;
      }
      reset();
    } catch (error) {
      // The call itself failed (network, deploy skew); action failures return above.
      Sentry.captureException(error);
      toast.error(CONNECTION_ERROR);
    } finally {
      setPendingId(null);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const selectTmdb = async (result: TmdbSearchResult) => {
    if (pendingTmdbId !== null) return;
    setPendingTmdbId(result.tmdbId);
    try {
      const res = await importTmdbMovieAction(result.tmdbId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await select(res.movie, true);
    } catch (error) {
      Sentry.captureException(error);
      toast.error(CONNECTION_ERROR);
    } finally {
      setPendingTmdbId(null);
    }
  };

  const activate = (option: Option) => {
    if (option.kind === 'db') void select(option.movie);
    else if (option.kind === 'tmdb') void selectTmdb(option.result);
    else void runTmdbSearch(trimmed, reqId.current);
  };

  const lookup = () => {
    if (!trimmed) return;
    closePanel();
    setMessage(null);
    startLookup(async () => {
      try {
        const result = await lookupMovieAction(trimmed);
        if (!result.ok) {
          setMessage(result.error);
          return;
        }
        // A match is only a suggestion: nothing is added until the user picks it.
        if (result.status === 'found' || result.status === 'multiple') {
          reqId.current += 1;
          setTmdbResults([]);
          setTmdbStatus('idle');
          setSuggestions(
            result.status === 'found' ? [result.movie] : result.movies
          );
          setHighlightIndex(-1);
          setIsOpen(true);
          return;
        }
        setMessage(result.message);
      } catch (error) {
        Sentry.captureException(error);
        setMessage(CONNECTION_ERROR);
      }
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePanel();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!showPanel || options.length === 0) return;
      e.preventDefault();
      const last = options.length - 1;
      setHighlightIndex((prev) =>
        e.key === 'ArrowDown'
          ? prev < last
            ? prev + 1
            : 0
          : prev <= 0
          ? last
          : prev - 1
      );
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const highlighted = options[highlightIndex];
      if (showPanel && highlighted) {
        activate(highlighted);
        return;
      }
      // A second Enter while TMDB is searching must not cancel it.
      if (tmdbStatus === 'searching') return;
      lookup();
    }
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            const value = e.target.value;
            setQuery(value);
            setHighlightIndex(-1);
            setMessage(null);
            setTmdbResults([]);
            setTmdbStatus('idle');
            if (value.trim().length >= 2) {
              setIsOpen(true);
            } else {
              reqId.current += 1;
              setSuggestions([]);
              setIsSearching(false);
              setIsOpen(false);
            }
          }}
          onKeyDown={onKeyDown}
          onFocus={() => {
            if (blurTimer.current) {
              clearTimeout(blurTimer.current);
              blurTimer.current = null;
            }
            if (trimmed.length >= 2) setIsOpen(true);
          }}
          onBlur={() => {
            blurTimer.current = setTimeout(closePanel, 150);
          }}
          placeholder={placeholder}
          disabled={disabled || isLookingUp}
          aria-label="Buscar película"
          aria-autocomplete="list"
          aria-expanded={showPanel}
          aria-controls={listboxId}
          aria-activedescendant={
            highlightIndex >= 0
              ? `${listboxId}-option-${highlightIndex}`
              : undefined
          }
          role="combobox"
          className="bg-background pl-10 text-sm"
        />

        {showPanel && (
          <div
            id={listboxId}
            role="listbox"
            aria-label="Sugerencias de películas"
            className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-2xl"
          >
            {isSearching && suggestions.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Buscando…
              </div>
            ) : (
              <>
                {suggestions.map((movie, index) => {
                  const year = releaseYear(movie.releaseDate);
                  const meta = [distinctOriginalTitle(movie), year]
                    .filter(Boolean)
                    .join(' · ');
                  const src = posterSrc(movie.posterUrl, 'w185');
                  const alreadyIn = excludedIds.includes(movie.id);
                  const isHighlighted = highlightIndex === index;

                  return (
                    <button
                      key={movie.id}
                      id={`${listboxId}-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      disabled={
                        alreadyIn ||
                        pendingId === movie.id ||
                        pendingTmdbId !== null
                      }
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setHighlightIndex(index)}
                      onClick={() => void select(movie)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg border border-transparent p-2.5 text-left transition',
                        isHighlighted && 'border-primary/40 bg-accent',
                        !isHighlighted && 'hover:bg-accent/60',
                        alreadyIn && 'opacity-50'
                      )}
                    >
                      <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-muted">
                        {src ? (
                          <AppImage
                            src={src}
                            alt={movie.title}
                            fill
                            className="object-cover"
                            sizes="40px"
                          />
                        ) : (
                          <Film className="m-auto mt-3.5 h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {movie.title}
                        </p>
                        {meta && (
                          <p className="truncate text-xs text-muted-foreground">
                            {meta}
                          </p>
                        )}
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {movie.imdbId}
                        </p>
                      </div>
                      {alreadyIn && (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          Ya está en la lista
                        </span>
                      )}
                    </button>
                  );
                })}

                {showTmdbPrompt && (
                  <button
                    id={`${listboxId}-option-${suggestions.length}`}
                    type="button"
                    role="option"
                    aria-selected={highlightIndex === suggestions.length}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setHighlightIndex(suggestions.length)}
                    onClick={() => void runTmdbSearch(trimmed, reqId.current)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg border border-transparent px-3 py-2.5 text-left text-sm text-muted-foreground transition',
                      highlightIndex === suggestions.length &&
                        'border-primary/40 bg-accent text-foreground',
                      highlightIndex !== suggestions.length &&
                        'hover:bg-accent/60'
                    )}
                  >
                    <Search className="h-4 w-4 shrink-0" />
                    ¿No está? Buscar en TMDB
                  </button>
                )}

                {tmdbStatus === 'searching' && (
                  <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    {suggestions.length === 0
                      ? 'No está en nuestra base, buscando en TMDB…'
                      : 'Buscando en TMDB…'}
                  </div>
                )}

                {tmdbStatus === 'error' && (
                  <p className="px-3 py-3 text-sm text-muted-foreground">
                    No pudimos buscar en TMDB. Probá de nuevo o pegá el ID de
                    IMDb.
                  </p>
                )}

                {tmdbStatus === 'done' && visibleTmdbResults.length === 0 && (
                  <p className="px-3 py-3 text-sm text-muted-foreground">
                    {suggestions.length > 0
                      ? 'TMDB no tiene otras coincidencias. Pegá el ID de IMDb y apretá Enter.'
                      : 'Tampoco la encontramos en TMDB. Pegá el ID de IMDb y apretá Enter.'}
                  </p>
                )}

                {visibleTmdbResults.length > 0 && (
                  <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    De TMDB
                  </p>
                )}
                {visibleTmdbResults.map((result, i) => {
                  const index = suggestions.length + i;
                  const year = result.releaseDate
                    ? releaseYear(result.releaseDate)
                    : null;
                  const meta = [distinctOriginalTitle(result), year]
                    .filter(Boolean)
                    .join(' · ');
                  const src = posterSrc(result.posterUrl, 'w185');
                  const isHighlighted = highlightIndex === index;
                  const isPending = pendingTmdbId === result.tmdbId;

                  return (
                    <button
                      key={result.tmdbId}
                      id={`${listboxId}-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      disabled={pendingTmdbId !== null}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setHighlightIndex(index)}
                      onClick={() => void selectTmdb(result)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg border border-transparent p-2.5 text-left transition',
                        isHighlighted && 'border-primary/40 bg-accent',
                        !isHighlighted && 'hover:bg-accent/60',
                        pendingTmdbId !== null && !isPending && 'opacity-50'
                      )}
                    >
                      <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-muted">
                        {src ? (
                          <AppImage
                            src={src}
                            alt={result.title}
                            fill
                            className="object-cover"
                            sizes="40px"
                          />
                        ) : (
                          <Film className="m-auto mt-3.5 h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {result.title}
                        </p>
                        {meta && (
                          <p className="truncate text-xs text-muted-foreground">
                            {meta}
                          </p>
                        )}
                      </div>
                      {isPending && (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                      )}
                    </button>
                  );
                })}

                {suggestions.length === 0 &&
                  tmdbStatus === 'idle' &&
                  !isSearching && (
                    <p className="px-3 py-3 text-sm text-muted-foreground">
                      Sin coincidencias. Pegá el ID de IMDb y apretá Enter para
                      buscarla.
                    </p>
                  )}
              </>
            )}
          </div>
        )}
      </div>
      {message && <p className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
