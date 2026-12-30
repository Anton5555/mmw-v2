'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppImage } from '@/components/ui/app-image';
import { useRouter } from 'next/navigation';
import * as Sentry from '@sentry/nextjs';
import { Command as CommandPrimitive } from 'cmdk';
import { ArrowUpRight, List, ListFilter, Loader2, Search } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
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
  getPaletteContextAction,
} from '@/lib/actions/movies/palette-context';
import {
  getMoviePrimaryHrefAction,
  searchMoviesAction,
  type PaletteRow,
} from '@/lib/actions/movies/search-movies';
import { searchQueVeoAction } from '@/lib/actions/que-veo/search';
import type { MovieSearchResult } from '@/lib/api/movie-search';
import {
  buildCommands,
  filterCommands,
  filterLists,
} from '@/lib/palette-commands';
import { CONNECTION_ERROR } from '@/lib/run-action';
import { useOpenMovieSheet } from './movie-sheet-host';
import { posterSrc } from '@/lib/poster-src';

const MIN_LENGTH = 2;
const DEBOUNCE_MS = 200;
/** Row B before it is chosen. */
const NOT_ASKED = { pending: false, error: '' };

type PaletteContext = Extract<
  Awaited<ReturnType<typeof getPaletteContextAction>>,
  { ok: true }
>;

const MovieSearchContext = createContext<{ open: () => void } | null>(null);

/** Opens the palette from anywhere under `MovieSearchProvider` (e.g. the top-bar button). */
export function useOpenMovieSearch() {
  const ctx = useContext(MovieSearchContext);
  return ctx?.open ?? (() => {});
}

function displayTitle(m: MovieSearchResult) {
  return m.originalLanguage === 'es' ? m.originalTitle : m.title;
}

export function isMac() {
  return (
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
  );
}

/** Lives inside the dialog content, so it unmounts (and resets) however the dialog closes. */
function PaletteBody({
  open,
  close,
  context,
}: {
  open: boolean;
  close: () => void;
  context: PaletteContext | null;
}) {
  const router = useRouter();
  const openMovie = useOpenMovieSheet();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MovieSearchResult[]>([]);
  const [settledQuery, setSettledQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState('');
  const [serverRow, setServerRow] = useState<PaletteRow | null>(null);
  const [ask, setAsk] = useState(NOT_ASKED);
  const latest = useRef('');
  // Bumped when the text changes or the palette closes: a late answer is dropped.
  const askId = useRef(0);

  const trimmed = query.trim();
  const tooShort = trimmed.length < MIN_LENGTH;

  // Commands and lists are filtered here; movies come from the server.
  const allCommands = buildCommands({
    hasMamParticipant: context?.hasMamParticipant ?? false,
    ltaRatingOpen: context?.ltaRatingOpen ?? false,
  });
  const commands = trimmed ? filterCommands(allCommands, trimmed) : allCommands;
  const lists = trimmed && context ? filterLists(context.lists, trimmed) : [];

  // Runs as soon as closing starts (the body stays on screen while the dialog
  // animates out) and if the page goes away with the palette open.
  useEffect(() => {
    if (!open) return;
    return () => {
      askId.current++;
    };
  }, [open]);
  // So a reopen before the dialog is gone can ask again.
  if (!open && ask !== NOT_ASKED) setAsk(NOT_ASKED);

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
            setServerRow(res.row);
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
  }, [trimmed, latest]);

  const selectMovie = (id: number) => {
    close();
    openMovie(id);
  };

  const go = (href: string) => {
    close();
    router.push(href);
  };

  const goToPage = async (id: number) => {
    const res = await getMoviePrimaryHrefAction(id);
    close();
    if (res.ok && res.href) router.push(res.href);
    else openMovie(id);
  };

  // Asked only when the member chooses the row: it may call the model.
  const askQueVeo = () => {
    if (!open || ask.pending) return;
    const id = ++askId.current;
    setAsk({ pending: true, error: '' });
    searchQueVeoAction(trimmed)
      .then((res) => {
        if (askId.current !== id) return;
        if (!res.ok) return setAsk({ pending: false, error: res.error });
        go(res.href);
      })
      .catch((e) => {
        Sentry.captureException(e);
        if (askId.current === id) setAsk({ pending: false, error: CONNECTION_ERROR });
      });
  };

  const movies = tooShort ? [] : results;
  // Unlike the titles, the row never outlives its text.
  const row = !tooShort && !error && settledQuery === trimmed ? serverRow : null;
  const chooseRow = () => {
    if (row?.kind === 'filters') go(row.href);
    else if (row) askQueVeo();
  };
  const values = [
    ...commands.map((c) => `cmd:${c.id}`),
    ...lists.map((l) => `list:${l.id}`),
    ...movies.map((m) => `movie:${m.id}`),
    ...(row ? [`row:${row.kind}`] : []),
  ];
  // A stale highlight (its row is gone) falls back to the first row.
  const current = values.includes(selected) ? selected : (values[0] ?? '');

  const openCurrent = () => {
    const sep = current.indexOf(':');
    const kind = current.slice(0, sep);
    const key = current.slice(sep + 1);
    if (kind === 'movie') void goToPage(Number(key));
    else if (kind === 'cmd') {
      const c = commands.find((x) => x.id === key);
      if (c) go(c.href);
    } else if (kind === 'list') go(`/lists/${key}`);
    else if (kind === 'row') chooseRow();
  };

  const moviesSettled =
    tooShort || (!loading && !error && settledQuery === trimmed);
  const showEmpty =
    trimmed.length > 0 &&
    !commands.length &&
    !lists.length &&
    !movies.length &&
    !row &&
    !error &&
    moviesSettled;

  return (
    <Command
      shouldFilter={false}
      value={current}
      onValueChange={setSelected}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && current) {
          e.preventDefault();
          openCurrent();
        }
      }}
      className="**:[[cmdk-input]]:h-12"
    >
      <div className="flex items-center border-b pl-3 pr-12" cmdk-input-wrapper="">
        <Search className="mr-2 size-4 shrink-0 opacity-50" />
        <CommandPrimitive.Input
          value={query}
          onValueChange={(v) => {
            setQuery(v);
            setSelected('');
            if (v.trim() !== trimmed) {
              askId.current++;
              setAsk(NOT_ASKED);
            }
          }}
          placeholder="Buscá una película, lista o sección"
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
        {showEmpty && (
          <CommandEmpty>
            <p>No encontramos nada.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Buscamos solo entre las películas que ya están en la app.
            </p>
          </CommandEmpty>
        )}
        {commands.length > 0 && (
          <CommandGroup heading="Ir a">
            {commands.map((c) => (
              <CommandItem
                key={c.id}
                value={`cmd:${c.id}`}
                onSelect={() => go(c.href)}
                className="gap-3 px-3 py-2"
              >
                <ArrowUpRight className="size-4 shrink-0 opacity-60" />
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {lists.length > 0 && (
          <CommandGroup heading="Listas">
            {lists.map((l) => (
              <CommandItem
                key={l.id}
                value={`list:${l.id}`}
                onSelect={() => go(`/lists/${l.id}`)}
                className="gap-3 px-3 py-2"
              >
                <List className="size-4 shrink-0 opacity-60" />
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                {l.status === 'OPEN' && (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    Abierta
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {(movies.length > 0 || (error && !tooShort)) && (
          <CommandGroup heading="Películas">
            {error && !tooShort && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No se pudo buscar. Probá de nuevo.
              </p>
            )}
            {movies.map((m) => {
              const tag = m.mamRank
                ? `MAM #${m.mamRank}`
                : m.inPublishedList
                  ? 'En listas'
                  : null;
              return (
                <CommandItem
                  key={m.id}
                  value={`movie:${m.id}`}
                  onSelect={() => selectMovie(m.id)}
                  className="gap-3 px-3 py-2"
                >
                  {m.posterUrl ? (
                    <AppImage
                      src={posterSrc(m.posterUrl, 'w185')}
                      alt=""
                      width={32}
                      height={48}
                      className="h-12 w-8 shrink-0 rounded-sm bg-white/5 object-cover"
                    />
                  ) : (
                    <span className="h-12 w-8 shrink-0 rounded-sm bg-white/5" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {displayTitle(m)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {m.year}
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
          </CommandGroup>
        )}
        {row && (
          <CommandGroup heading="Buscar en ¿Qué veo?">
            <CommandItem value={`row:${row.kind}`} onSelect={chooseRow} className="gap-3 px-3 py-2">
              {ask.pending ? (
                <Loader2 className="size-4 shrink-0 animate-spin opacity-60" aria-hidden />
              ) : (
                <ListFilter className="size-4 shrink-0 opacity-60" />
              )}
              <span className="min-w-0 flex-1 break-words">
                {row.kind === 'filters' ? (
                  `Buscar: ${row.labels.join(' · ')}`
                ) : (
                  <>
                    <span className="block">{`Buscar «${trimmed}» en ¿Qué veo?`}</span>
                    {row.privacyNote && (
                      <span className="block text-xs text-muted-foreground">
                        Si no alcanza con nuestro buscador, el texto se procesa con Cloudflare. No
                        se guarda.
                      </span>
                    )}
                  </>
                )}
              </span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
      {/* Always mounted, so screen readers announce what appears in it. */}
      <p
        role="status"
        className={ask.error ? 'border-t px-3 py-2 text-sm text-muted-foreground' : 'sr-only'}
      >
        {ask.pending ? 'Buscando…' : ask.error}
      </p>
      <div className="hidden border-t px-3 py-2 text-xs text-muted-foreground md:block">
        Enter abre · ⌘/Ctrl+Enter abre la página de la película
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
  const [context, setContext] = useState<PaletteContext | null>(null);
  const requested = useRef(false);

  // Loaded once, on the first open of the page load. A failure only hides
  // lists and the conditional commands.
  useEffect(() => {
    if (!open || requested.current) return;
    requested.current = true;
    getPaletteContextAction()
      .then((res) => {
        if (res.ok) setContext(res);
      })
      .catch(() => {});
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The button offsets center the close X on the 48px input row. */}
      <DialogContent className="overflow-hidden p-0 shadow-lg sm:p-0 [&>button]:top-1 sm:[&>button]:top-2">
        <DialogTitle className="sr-only">Buscar o ir a…</DialogTitle>
        <DialogDescription className="sr-only">
          Buscá una película, lista o sección
        </DialogDescription>
        <PaletteBody
          open={open}
          close={() => onOpenChange(false)}
          context={context}
        />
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
