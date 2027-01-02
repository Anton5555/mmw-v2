'use client';

import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { autoScrollWindowForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element';
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge';
import { ArrowDown, ArrowUp, Film, X } from 'lucide-react';
import { MovieSearch } from '@/components/movie-search';
import { AppImage } from '@/components/ui/app-image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DropZone } from '@/components/year-tops/drop-zone';
import { isPickDrag, isPickDrop, toEdge } from '@/components/year-tops/pick-dnd';
import { PickRow } from '@/components/year-tops/pick-row';
import { placeFavoriteAction } from '@/lib/actions/favorites/place-favorite';
import { removeFavoriteAction } from '@/lib/actions/favorites/remove-favorite';
import { setFavoriteNoteAction } from '@/lib/actions/favorites/set-favorite-note';
import type { MyFavorite, MyFavorites } from '@/lib/api/member-favorites';
import type { MovieCardData } from '@/lib/api/movies';
import { FAVORITE_LIMITS, NOTE_MAX_LENGTH } from '@/lib/favorites';
import { posterSrc } from '@/lib/poster-src';
import { runAction } from '@/lib/run-action';
import { releaseYear } from '@/lib/utils/release-year';
import type { MemberFavoriteList } from '@generated/prisma/client';
import {
  applyPlace,
  planDrop,
  refusesPlace,
  type FavoriteDragData,
  type FavoriteDropData,
} from './favorites-dnd';

const SECTIONS = [
  {
    list: 'PODIUM',
    key: 'podium',
    id: 'podio',
    title: 'Podio',
    help: 'Tus tres películas de todos los tiempos, en orden. Cada una puede llevar una nota.',
  },
  {
    list: 'RUNNER_UP',
    key: 'runnersUp',
    id: 'casi-entran',
    title: 'Casi entran',
    help: 'Hasta cinco que se quedaron afuera del podio.',
  },
] as const;

/** Saved on blur; Enter blurs. */
function NoteField({
  movie,
  onSave,
}: {
  movie: MyFavorite;
  /** Resolves to false when the save failed. */
  onSave: (note: string) => Promise<boolean>;
}) {
  const saved = movie.note ?? '';
  const [draft, setDraft] = useState(saved);
  const [previous, setPrevious] = useState(saved);
  /** Last note sent that the server data does not show yet. */
  const [sent, setSent] = useState<string | null>(null);
  // Follow the server value unless the member has typed something else. While a
  // newer note is on its way, an older one arriving does not replace it.
  if (saved !== previous) {
    setPrevious(saved);
    if (sent === null) {
      if (draft.trim() === previous) setDraft(saved);
    } else if (saved === sent) {
      setSent(null);
    }
  }
  const save = async () => {
    const note = draft.trim();
    if (note === (sent ?? saved)) return;
    setSent(note);
    // After a failure the next blur tries again.
    if (!(await onSave(note))) setSent((current) => (current === note ? null : current));
  };
  const countId = `nota-${movie.id}`;

  return (
    <div className="flex basis-full items-center gap-2">
      <Input
        value={draft}
        maxLength={NOTE_MAX_LENGTH}
        placeholder="¿Por qué está en tu podio? (opcional)"
        aria-label={`Nota sobre ${movie.title}`}
        aria-describedby={countId}
        className="bg-background text-sm"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
        }}
        onBlur={() => void save()}
      />
      <span id={countId} className="shrink-0 text-xs tabular-nums text-muted-foreground">
        {draft.length}/{NOTE_MAX_LENGTH}
      </span>
    </div>
  );
}

export function FavoritesEditor({ data }: { data: MyFavorites }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Moves show at once; if the save fails the list goes back to the server data.
  const [lists, setLists] = useOptimistic(data);
  const [dragging, setDragging] = useState<FavoriteDragData | null>(null);

  const place = (movie: MyFavorite, list: MemberFavoriteList, position: number) => {
    startTransition(async () => {
      // A refused move is still sent: the server answers with the reason.
      if (!refusesPlace(lists, movie.id, list)) {
        setLists(applyPlace(lists, movie, list, position));
      }
      const result = await runAction(
        placeFavoriteAction({ movieId: movie.id, list, position })
      );
      if (result) router.refresh();
    });
  };

  const remove = (movie: MyFavorite) => {
    startTransition(async () => {
      setLists({
        podium: lists.podium.filter((m) => m.id !== movie.id),
        runnersUp: lists.runnersUp.filter((m) => m.id !== movie.id),
      });
      const result = await runAction(removeFavoriteAction({ movieId: movie.id }));
      if (result) router.refresh();
    });
  };

  // Not in the transition: a blur that saves must not disable the button being clicked.
  const saveNote = async (movieId: number, note: string) => {
    const result = await runAction(setFavoriteNoteAction({ movieId, note }));
    if (result) router.refresh();
    return result !== null;
  };

  const add = (list: MemberFavoriteList) => async (movie: MovieCardData) => {
    const result = await placeFavoriteAction({
      movieId: movie.id,
      list,
      position: FAVORITE_LIMITS[list],
    });
    if (result.ok) router.refresh();
    return result;
  };

  const handleDrop = (
    source: FavoriteDragData,
    target: FavoriteDropData,
    edge: 'top' | 'bottom' | null
  ) => {
    if (isPending) return;
    const movie = [...lists.podium, ...lists.runnersUp].find((m) => m.id === source.movieId);
    const plan = movie ? planDrop(lists, source, target, edge) : null;
    if (movie && plan) place(movie, plan.list, plan.position);
  };

  // The monitor outlives renders, so it calls the latest handler through a ref.
  const handleDropRef = useRef(handleDrop);
  useEffect(() => {
    handleDropRef.current = handleDrop;
  });

  useEffect(
    () =>
      combine(
        autoScrollWindowForElements(),
        monitorForElements({
          canMonitor: ({ source }) => isPickDrag(source.data),
          onDragStart: ({ source }) => {
            if (isPickDrag<MemberFavoriteList>(source.data)) setDragging(source.data);
          },
          onDrop: ({ source, location }) => {
            setDragging(null);
            const target = location.current.dropTargets[0];
            if (!target || !isPickDrag<MemberFavoriteList>(source.data)) return;
            if (!isPickDrop(target.data)) return;
            handleDropRef.current(
              source.data,
              // The targets on this page carry favourite list names as zones.
              target.data as unknown as FavoriteDropData,
              toEdge(extractClosestEdge(target.data))
            );
          },
        })
      ),
    []
  );

  const isRefused = (zone: MemberFavoriteList) => (source: FavoriteDragData) =>
    refusesPlace(lists, source.movieId, zone);

  const allIds = [...lists.podium, ...lists.runnersUp].map((m) => m.id);

  return (
    <div className="space-y-10">
      {SECTIONS.map(({ list, key, id, title, help }) => {
        const movies = lists[key];
        const limit = FAVORITE_LIMITS[list];
        return (
          <DropZone
            key={list}
            zone={list}
            enabled
            dragging={dragging}
            isRefused={isRefused(list)}
            labelledBy={id}
            className="space-y-3"
          >
            <div className="flex items-center gap-2">
              <h2 id={id} className="text-xl font-semibold text-foreground">
                {title}
              </h2>
              <Badge variant="outline">
                {movies.length}/{limit}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">{help}</p>
            {movies.length < limit && (
              <MovieSearch excludedIds={allIds} disabled={isPending} onSelect={add(list)} />
            )}
            {movies.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                Todavía no sumaste ninguna.
              </p>
            ) : (
              <ol className="space-y-2">
                {movies.map((movie, index) => {
                  const src = posterSrc(movie.posterUrl, 'w185');
                  const otherList = list === 'PODIUM' ? 'RUNNER_UP' : 'PODIUM';
                  const moveLabel = list === 'PODIUM' ? 'A Casi entran' : 'Al podio';
                  return (
                    <PickRow
                      key={movie.id}
                      movieId={movie.id}
                      from={list}
                      dragEnabled
                      rowDropZone={list}
                      isRefused={isRefused(list)}
                      className="flex-wrap rounded-xl border border-border bg-card p-2 pr-3"
                    >
                      <span className="w-6 shrink-0 text-center font-mono text-sm text-muted-foreground tabular-nums">
                        {index + 1}
                      </span>
                      <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-muted">
                        {src ? (
                          <AppImage src={src} alt="" fill className="object-cover" sizes="40px" />
                        ) : (
                          <Film
                            className="absolute inset-0 m-auto h-4 w-4 text-muted-foreground"
                            aria-hidden
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 basis-32">
                        <p className="truncate text-sm font-medium text-foreground">{movie.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {releaseYear(movie.releaseDate)}
                        </p>
                      </div>
                      <div className="ml-auto flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={
                            list === 'PODIUM'
                              ? `Pasar ${movie.title} a Casi entran`
                              : `Pasar ${movie.title} al podio`
                          }
                          disabled={isPending}
                          onClick={() => place(movie, otherList, FAVORITE_LIMITS[otherList])}
                        >
                          {moveLabel}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Subir ${movie.title}`}
                          disabled={isPending || index === 0}
                          onClick={() => place(movie, list, index)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Bajar ${movie.title}`}
                          disabled={isPending || index === movies.length - 1}
                          onClick={() => place(movie, list, index + 2)}
                        >
                          <ArrowDown />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Quitar ${movie.title}`}
                          disabled={isPending}
                          onClick={() => remove(movie)}
                        >
                          <X />
                        </Button>
                      </div>
                      {list === 'PODIUM' && (
                        <NoteField movie={movie} onSave={(note) => saveNote(movie.id, note)} />
                      )}
                    </PickRow>
                  );
                })}
              </ol>
            )}
          </DropZone>
        );
      })}
    </div>
  );
}
