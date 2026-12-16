'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Command as CommandPrimitive } from 'cmdk';
import { Loader2, Search } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  getMoviePrimaryHrefAction,
  searchMoviesAction,
} from '@/lib/actions/movies/search-movies';
import type { MovieSearchResult } from '@/lib/api/movie-search';
import { useOpenMovieSheet } from './movie-sheet-host';

const MIN_LENGTH = 2;
const DEBOUNCE_MS = 200;

const MovieSearchContext = createContext<{ open: () => void } | null>(null);

/** Opens the palette from anywhere under `MovieSearchProvider` (e.g. the top-bar button). */
export function useOpenMovieSearch() {
  const ctx = useContext(MovieSearchContext);
  return ctx?.open ?? (() => {});
}

function displayTitle(m: MovieSearchResult) {
  return m.originalLanguage === 'es' ? m.originalTitle : m.title;
}

function isMac() {
  return (
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
  );
}

/** Lives inside the dialog content, so it unmounts (and resets) however the dialog closes. */
function PaletteBody({ close }: { close: () => void }) {
  const router = useRouter();
  const openMovie = useOpenMovieSheet();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MovieSearchResult[]>([]);
  const [settledQuery, setSettledQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState('');
  const latest = useRef('');

  const trimmed = query.trim();
  const tooShort = trimmed.length < MIN_LENGTH;

  useEffect(() => {
    latest.current = trimmed;
    // Too short: any in-flight response is dropped (latest no longer matches).
    if (trimmed.length < MIN_LENGTH) return;

    const timer = setTimeout(() => {
      setLoading(true);
      searchMoviesAction(trimmed)
        .then((res) => {
          if (latest.current !== trimmed) return; // out-of-order response
          if (res.ok) {
            setResults(res.results);
            // New results replace the list: highlight the first one so Enter
            // opens it (a stale value from the previous list matches nothing).
            setSelected(res.results[0] ? String(res.results[0].id) : '');
            setError(false);
          } else {
            setError(true);
          }
          setSettledQuery(trimmed);
          setLoading(false);
        })
        .catch(() => {
          if (latest.current !== trimmed) return;
          setError(true);
          setSettledQuery(trimmed);
          setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  const select = (id: number) => {
    close();
    openMovie(id);
  };

  const goToPage = async (id: number) => {
    const res = await getMoviePrimaryHrefAction(id);
    close();
    if (res.ok && res.href) router.push(res.href);
    else openMovie(id);
  };

  const visible = tooShort ? [] : results;
  const showEmpty =
    !tooShort && !loading && !error && settledQuery === trimmed && !results.length;
  const mod = isMac() ? '⌘' : 'Ctrl';

  return (
        <Command
          shouldFilter={false}
          value={selected}
          onValueChange={setSelected}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && selected) {
              e.preventDefault();
              void goToPage(Number(selected));
            }
          }}
          className="**:[[cmdk-input]]:h-12"
        >
          <div className="flex items-center border-b pl-3 pr-12" cmdk-input-wrapper="">
            <Search className="mr-2 size-4 shrink-0 opacity-50" />
            <CommandPrimitive.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Buscá una película por título o ID de IMDb"
              className="flex h-11 w-full bg-transparent py-3 text-sm outline-hidden placeholder:text-muted-foreground"
            />
            {loading && !tooShort && (
              <Loader2
                className="size-4 shrink-0 animate-spin opacity-60"
                aria-label="Buscando"
              />
            )}
          </div>
          <CommandList className="max-h-[360px]">
            {tooShort && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Escribí al menos 2 letras.
              </p>
            )}
            {error && !tooShort && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No se pudo buscar. Probá de nuevo.
              </p>
            )}
            {showEmpty && (
              <CommandEmpty>
                <p>No encontramos esa película.</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Buscamos solo entre las películas que ya están en la app.
                </p>
              </CommandEmpty>
            )}
            {visible.map((m) => {
              const year = m.year;
              const tag = m.mamRank
                ? `MAM #${m.mamRank}`
                : m.inPublishedList
                  ? 'En listas'
                  : null;
              return (
                <CommandItem
                  key={m.id}
                  value={String(m.id)}
                  onSelect={() => select(m.id)}
                  className="gap-3 px-3 py-2"
                >
                  <Image
                    src={m.posterUrl}
                    alt=""
                    width={32}
                    height={48}
                    unoptimized
                    className="h-12 w-8 shrink-0 rounded-sm bg-white/5 object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {displayTitle(m)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {year}
                    </span>
                  </span>
                  {tag && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {tag}
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandList>
          <div className="hidden border-t px-3 py-2 text-xs text-muted-foreground md:block">
            {`Enter abre la ficha · ${mod}+Enter abre la página`}
          </div>
        </Command>
  );
}

function Palette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 shadow-lg sm:p-0">
        <DialogTitle className="sr-only">Buscar película</DialogTitle>
        <DialogDescription className="sr-only">
          Buscá una película por título o ID de IMDb
        </DialogDescription>
        <PaletteBody close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounts the palette once and listens for Ctrl+K / Cmd+K. */
export function MovieSearchProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <MovieSearchContext.Provider value={{ open: () => setOpen(true) }}>
      {children}
      <Palette open={open} onOpenChange={setOpen} />
    </MovieSearchContext.Provider>
  );
}
