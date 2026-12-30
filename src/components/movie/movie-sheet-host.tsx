'use client';

import { useEffect, useEffectEvent, useState, ViewTransition } from 'react';
import { usePathname } from 'next/navigation';
import { useQueryState } from 'nuqs';
import {
  getMovieSheetDataAction,
  type MovieSheetData,
  type MovieSheetKind,
} from '@/lib/actions/movies/get-movie-sheet-data';
import { MovieDetail } from './movie-detail';
import { MovieHeroPreview } from './movie-hero';
import { MovieSheet } from './movie-sheet';
import {
  movieParam,
  useMovieSheet,
} from './movie-sheet-context';

const MOVIE_HREF = /^\/(?:lists|mam|year-tops|imdb-lta)\/movie\/(\d+)\/?$/;

/** True when the current `?movie=` entry was pushed by us (so close = back). */
let openedInApp = false;

/** Tells the host what opened a sheet. An event, as Ctrl+K is outside the provider. */
const OPEN_EVENT = 'movie-sheet:open';

/**
 * How long after the request a flight waits to show the answer: past the 300 ms
 * of `.movie-poster` in globals.css, so it can't cancel the opening transition.
 */
const FLIGHT_SETTLE_MS = 400;

export function useOpenMovieSheet() {
  const [movieId, setMovieId] = useQueryState('movie', movieParam);
  /** Pass the tapped button of a poster card to fly its poster. */
  return (id: number, trigger?: HTMLElement) => {
    // Already open (or opening): a second history entry would need a second X.
    if (movieId === id) return;
    window.dispatchEvent(
      new CustomEvent(OPEN_EVENT, { detail: { id, trigger } })
    );
    openedInApp = true;
    void setMovieId(id);
  };
}

function getContext(pathname: string): {
  kind: MovieSheetKind;
  listId?: string;
} {
  const list = pathname.match(/^\/lists\/(\d+)/);
  if (list) return { kind: 'list', listId: list[1] };
  if (pathname.startsWith('/year-tops')) return { kind: 'year-top' };
  if (pathname.startsWith('/imdb-lta')) return { kind: 'imdb-lta' };
  // ¿Qué veo hoy? mixes MAM and list-only movies; the year-top kind loads any movie.
  if (pathname.startsWith('/que-veo')) return { kind: 'year-top' };
  return { kind: 'mam' };
}

function fullPageHref(id: number, kind: MovieSheetKind, listId?: string) {
  if (kind === 'list') {
    return `/lists/movie/${id}${listId ? `?listId=${listId}` : ''}`;
  }
  const base =
    kind === 'year-top' ? '/year-tops' : kind === 'imdb-lta' ? '/imdb-lta' : '/mam';
  return `${base}/movie/${id}`;
}

function SkeletonBody() {
  return (
    <div className="space-y-4 px-4 py-6">
      <div className="h-20 rounded-xl bg-white/5" />
      <div className="h-32 rounded-xl bg-white/5" />
      <div className="h-32 rounded-xl bg-white/5" />
    </div>
  );
}

function SheetSkeleton() {
  return (
    <div className="animate-pulse" aria-hidden>
      <div className="flex gap-4 px-4 pb-6 pt-6">
        <div className="aspect-[2/3] w-[110px] shrink-0 rounded-2xl bg-white/5" />
        <div className="flex-1 space-y-3 pt-8">
          <div className="h-7 w-3/4 rounded bg-white/10" />
          <div className="h-4 w-1/2 rounded bg-white/5" />
          <div className="h-7 w-32 rounded bg-white/5" />
        </div>
      </div>
      <SkeletonBody />
    </div>
  );
}

/**
 * Sheet driven by `?movie=<id>`. The param is updated shallowly (no server
 * render of the page underneath) and the details are fetched on demand.
 */
export function MovieSheetHost() {
  // `movieId` is the URL; `shownId` is what's on screen, one transition later.
  const { movieId, shownId, setMovieId, source, setSource } = useMovieSheet();
  const pathname = usePathname();
  const { kind, listId } = getContext(pathname);
  const contextKey = `${kind}:${listId ?? ''}`;
  const key = shownId == null ? null : `${contextKey}:${shownId}`;

  // Decided once per opened movie and kept through its closing render: a page
  // change or a cleared `source` must not swap the sheet that is open. A direct
  // URL is never a flight. Holds the card's `sizes` while its movie flies.
  const [previousId, setPreviousId] = useState(shownId);
  const [flightSizes, setFlightSizes] = useState<string | null>(null);
  const flight = flightSizes != null;
  if (shownId !== previousId) {
    setPreviousId(shownId);
    if (shownId != null) {
      setFlightSizes(
        source?.movieId === shownId && source.pathname === pathname
          ? source.sizes
          : null
      );
    }
  }

  // Latest values for the listeners below, without resubscribing.
  const isCurrent = useEffectEvent((id: number) => movieId === id);
  const isFlightTo = useEffectEvent(
    (id: number) => source?.movieId === id && source.pathname === pathname
  );
  const getPathname = useEffectEvent(() => pathname);

  const [loaded, setLoaded] = useState<{
    key: string;
    id: number;
    kind: MovieSheetKind;
    listId?: string;
    data: MovieSheetData | null;
  } | null>(null);

  // Open the sheet instead of navigating when a movie link is clicked.
  useEffect(() => {
    // A normal update, so the card has its shared name before the deferred
    // render that opens the sheet. No card clears the last one.
    const takeOff = (movieId: number, trigger?: HTMLElement) => {
      const card = trigger?.closest<HTMLElement>('[data-poster-card]')?.dataset;
      setSource(
        trigger && card?.posterUrl && 'startViewTransition' in document
          ? {
              cardId: card.posterCard!,
              movieId,
              title: card.posterTitle!,
              posterUrl: card.posterUrl,
              sizes: card.posterSizes!,
              pathname: getPathname(),
              trigger,
            }
          : null
      );
    };
    const onOpen = (e: Event) => {
      const { id, trigger } = (
        e as CustomEvent<{ id: number; trigger?: HTMLElement }>
      ).detail;
      takeOff(id, trigger);
    };

    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const anchor = (e.target as Element | null)?.closest?.('a');
      if (!anchor || (anchor.target && anchor.target !== '_self')) return;
      if (anchor.hasAttribute('download')) return;
      // Links that must leave the sheet (e.g. "Abrir página completa").
      if (anchor.hasAttribute('data-no-sheet')) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const match = url.pathname.match(MOVIE_HREF);
      if (!match) return;

      e.preventDefault();
      e.stopPropagation();
      const id = parseInt(match[1]);
      // A second tap before the sheet shows must not push a second entry.
      if (isCurrent(id)) return;
      openedInApp = true;
      takeOff(id, anchor);
      void setMovieId(id);
    };

    document.addEventListener('click', onClick, true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [setMovieId, setSource]);

  useEffect(() => {
    if (movieId == null) {
      openedInApp = false;
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    const flying = isFlightTo(movieId);
    const showFrom = Date.now() + (flying ? FLIGHT_SETTLE_MS : 0);
    // A plain update: a transition would animate the poster a second time, and
    // closing would have to wait for it.
    const save = (data: MovieSheetData | null) => {
      if (cancelled) return;
      const key = `${contextKey}:${movieId}`;
      const show = async () => {
        // A slow phone can still be animating when the hold ends.
        if (flying) {
          // `next build` type-checks with TypeScript 5, which lacks this property.
          const { activeViewTransition } = document as Document & {
            activeViewTransition?: ViewTransition | null;
          };
          await activeViewTransition?.finished.catch(() => {});
        }
        if (!cancelled) setLoaded({ key, id: movieId, kind, listId, data });
      };
      const wait = showFrom - Date.now();
      if (wait > 0) timer = window.setTimeout(show, wait);
      else void show();
    };
    getMovieSheetDataAction(movieId, kind, listId)
      .then((result) => save(result.ok ? result.data : null))
      .catch(() => save(null));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [movieId, kind, listId, contextKey]);

  const close = () => {
    if (openedInApp) {
      openedInApp = false;
      window.history.back();
    } else {
      void setMovieId(null, { history: 'replace' });
    }
  };

  // Keep the last loaded movie around so the sheet can animate out.
  const current = loaded?.key === key ? loaded : null;
  const shown = current ?? loaded;
  // In flight the sheet leaves at once, so its poster can travel back. Otherwise
  // it stays mounted to slide out.
  if (shownId == null && (flight || !loaded)) return null;

  const data = current?.data ?? null;
  const title = data
    ? data.movie.originalLanguage === 'es'
      ? data.movie.originalTitle
      : data.movie.title
    : 'Película';

  const sheet = (
    <MovieSheet
      // A flight needs a dialog that mounts already open.
      key={flight ? 'flight' : 'slide'}
      flight={flight}
      returnFocusTo={flight ? source?.trigger : undefined}
      open={shownId != null}
      onClose={close}
      title={title}
      fullPageHref={
        current?.data?.fullPageHref ??
        fullPageHref(
          shownId ?? shown?.id ?? 0,
          shown?.kind ?? kind,
          shown?.listId ?? listId
        )
      }
    >
      {!shown || (shownId != null && !current) ? (
        flight && source?.movieId === shownId ? (
          <>
            <MovieHeroPreview
              title={source.title}
              posterUrl={source.posterUrl}
              sizes={flightSizes}
            />
            <div className="animate-pulse" aria-hidden>
              <SkeletonBody />
            </div>
          </>
        ) : (
          <SheetSkeleton />
        )
      ) : shown.data ? (
        <MovieDetail
          compact
          flightSizes={flightSizes ?? undefined}
          movie={shown.data.movie}
          rank={shown.data.rank}
          director={shown.data.director}
          genre={shown.data.genre}
          seen={shown.data.seen}
          otherLists={shown.data.otherLists}
          yearTopSummary={shown.data.yearTopSummary}
          watchProviders={shown.data.watchProviders}
        />
      ) : (
        <p className="px-4 py-12 text-center text-sm text-zinc-400">
          No se pudo cargar la película.
        </p>
      )}
    </MovieSheet>
  );
  // Only a flight gets a boundary: any other sheet would start a view transition
  // on its first open. A flight sheet leaves at once; this fades its snapshot.
  return flight ? (
    <ViewTransition default="none" exit="movie-sheet">
      {sheet}
    </ViewTransition>
  ) : (
    sheet
  );
}
