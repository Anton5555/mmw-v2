'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import Image from 'next/image';
import { toast } from 'sonner';
import { Film, Loader2, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { lookupMovieAction } from '@/lib/actions/imdb-lta/lookup-movie';
import { searchNominationsAction } from '@/lib/actions/imdb-lta/search-nominations';
import type { MovieCardData } from '@/lib/api/movies';
import type { ListActionResult } from '@/lib/lists/action-result';
import { posterSrc } from '@/lib/poster-src';

type MovieSearchProps = {
  /** Called with the movie the user picked (suggestion click, Enter, or IMDb id lookup). */
  onSelect: (
    movie: MovieCardData
  ) => Promise<ListActionResult | void> | ListActionResult | void;
  /** Movie ids already in the target: shown as "Ya está en la lista" and not selectable. */
  excludedIds?: number[];
  disabled?: boolean;
  placeholder?: string;
};

function releaseYear(date: Date | string) {
  const year = new Date(date).getFullYear();
  return Number.isNaN(year) ? null : year;
}

/**
 * Typeahead over the movies we already have (DB only). Enter with a name or an
 * IMDb id falls back to `lookupMovieAction`, which can import from TMDB by id.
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
  const reqId = useRef(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const trimmed = query.trim();
  const showPanel = isOpen && !disabled && trimmed.length >= 2;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || disabled) return;

    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setIsSearching(true);
      setIsOpen(true);
      try {
        const results = await searchNominationsAction(q);
        if (reqId.current === id) setSuggestions(results);
      } catch {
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
    setIsSearching(false);
    setMessage(null);
    closePanel();
  };

  const select = async (movie: MovieCardData) => {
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
      toast.error(
        error instanceof Error ? error.message : 'Error al agregar la película'
      );
    } finally {
      setPendingId(null);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const lookup = () => {
    if (!trimmed) return;
    closePanel();
    setMessage(null);
    startLookup(async () => {
      try {
        const result = await lookupMovieAction(trimmed);
        // A match is only a suggestion: nothing is added until the user picks it.
        if (result.status === 'found' || result.status === 'multiple') {
          reqId.current += 1;
          setSuggestions(
            result.status === 'found' ? [result.movie] : result.movies
          );
          setHighlightIndex(-1);
          setIsOpen(true);
          return;
        }
        setMessage(result.message);
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : 'Error al buscar la película'
        );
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
      if (!showPanel || suggestions.length === 0) return;
      e.preventDefault();
      const last = suggestions.length - 1;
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
      const highlighted = suggestions[highlightIndex];
      if (showPanel && highlighted) {
        void select(highlighted);
        return;
      }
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
            ) : suggestions.length > 0 ? (
              suggestions.map((movie, index) => {
                const year = releaseYear(movie.releaseDate);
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
                    disabled={alreadyIn || pendingId === movie.id}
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
                        <Image
                          src={src}
                          alt={movie.title}
                          fill
                          className="object-cover"
                          sizes="40px"
                          unoptimized
                        />
                      ) : (
                        <Film className="m-auto mt-3.5 h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {movie.title}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {movie.originalTitle}
                        {year ? ` · ${year}` : ''}
                      </p>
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
              })
            ) : (
              <p className="px-3 py-3 text-sm text-muted-foreground">
                Sin coincidencias. Pegá el ID de IMDb y apretá Enter para
                buscarla.
              </p>
            )}
          </div>
        )}
      </div>
      {message && <p className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
