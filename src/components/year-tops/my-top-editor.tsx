'use client';

import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { autoScrollWindowForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element';
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge';
import { ArrowDown, ArrowUp, Film, NotebookPen, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MovieSearch } from '@/components/movie-search';
import { addYearTopPickAction } from '@/lib/actions/year-tops/add-pick';
import { moveYearTopPickToDraftAction } from '@/lib/actions/year-tops/move-pick-to-draft';
import { removeYearTopPickAction } from '@/lib/actions/year-tops/remove-pick';
import { placeYearTopPickAction } from '@/lib/actions/year-tops/place-pick';
import { moveYearTopPickAction } from '@/lib/actions/year-tops/move-pick';
import { addYearTopDraftAction } from '@/lib/actions/year-tops/add-draft';
import { removeYearTopDraftAction } from '@/lib/actions/year-tops/remove-draft';
import type { MovieCardData } from '@/lib/api/movies';
import type { MyYearTop } from '@/lib/api/year-top-submission';
import type { ListActionResult } from '@/lib/lists/action-result';
import { posterSrc } from '@/lib/poster-src';
import type { YearTopPickType } from '@generated/prisma/client';
import { DropZone } from './drop-zone';
import { PickRow } from './pick-row';
import {
  applyPlan,
  isPickDrag,
  isPickDrop,
  planDrop,
  refusesDrop,
  toEdge,
  type DropZoneId,
  type PickDragData,
  type PickDropData,
  type PickLists,
} from './pick-dnd';

type MyTopEditorProps = {
  year: number;
  /** Picks can change only while the season is open; drafts until it is published. */
  picksEditable: boolean;
  draftsEditable: boolean;
  data: MyYearTop;
};

function MovieThumb({ movie }: { movie: MovieCardData }) {
  const src = posterSrc(movie.posterUrl, 'w185');
  return (
    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-muted">
      {src ? (
        <Image src={src} alt="" fill className="object-cover" sizes="40px" unoptimized />
      ) : (
        <Film className="absolute inset-0 m-auto h-4 w-4 text-muted-foreground" aria-hidden />
      )}
    </div>
  );
}

function movieYear(movie: MovieCardData) {
  const year = new Date(movie.releaseDate).getFullYear();
  return Number.isNaN(year) ? '' : String(year);
}

export function MyTopEditor({ year, picksEditable, draftsEditable, data }: MyTopEditorProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const serverLists: PickLists = {
    top10: data.top10,
    worst3: data.worst3,
    bestSeen: data.bestSeen,
    drafts: data.drafts,
  };
  // Drops show at once; if the save fails the list goes back to the server data.
  const [lists, setLists] = useOptimistic(serverLists);
  const [dragging, setDragging] = useState<PickDragData | null>(null);

  // Every change is saved right away; the server data is the source of truth.
  const run = (action: () => Promise<ListActionResult>, success?: string) => {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        if (success) toast.success(success);
        router.refresh();
      } catch {
        toast.error('No se pudo guardar el cambio');
      }
    });
  };

  const selectForPick = (pickType: YearTopPickType) => async (movie: MovieCardData) => {
    const result = await addYearTopPickAction({ year, movieId: movie.id, pickType });
    if (result.ok) router.refresh();
    return result;
  };

  const findMovie = (movieId: number) =>
    [...lists.top10, ...lists.worst3, ...(lists.bestSeen ? [lists.bestSeen] : []), ...lists.drafts].find(
      (m) => m.id === movieId
    );

  const handleDrop = (
    source: PickDragData,
    target: PickDropData,
    edge: 'top' | 'bottom' | null
  ) => {
    if (isPending) return;
    const movie = findMovie(source.movieId);
    const plan = movie ? planDrop(lists, source, target, edge) : null;
    if (!movie || !plan) return;

    startTransition(async () => {
      setLists(applyPlan(lists, movie, plan));
      try {
        const result =
          plan.type === 'remove'
            ? await moveYearTopPickToDraftAction({
                year,
                movieId: movie.id,
                pickType: plan.pickType,
              })
            : await placeYearTopPickAction({
                year,
                movieId: movie.id,
                pickType: plan.pickType,
                position: plan.position,
                from: plan.from,
              });
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        router.refresh();
      } catch {
        toast.error('No se pudo guardar el cambio');
      }
    });
  };

  // The monitor outlives renders, so it calls the latest handler through a ref.
  const handleDropRef = useRef(handleDrop);
  useEffect(() => {
    handleDropRef.current = handleDrop;
  });

  useEffect(() => {
    if (!picksEditable) return;
    return combine(
      autoScrollWindowForElements(),
      monitorForElements({
        canMonitor: ({ source }) => isPickDrag(source.data),
        onDragStart: ({ source }) => {
          if (isPickDrag(source.data)) setDragging(source.data);
        },
        onDrop: ({ source, location }) => {
          setDragging(null);
          const target = location.current.dropTargets[0];
          if (!target || !isPickDrag(source.data) || !isPickDrop(target.data)) return;
          handleDropRef.current(source.data, target.data, toEdge(extractClosestEdge(target.data)));
        },
      })
    );
  }, [picksEditable]);

  const isRefused = (zone: DropZoneId) => (source: PickDragData) =>
    refusesDrop(lists, source, zone);

  const inList = (pickType: YearTopPickType, movieId: number) =>
    pickType === 'TOP_10'
      ? lists.top10.some((m) => m.id === movieId)
      : pickType === 'WORST_3'
        ? lists.worst3.some((m) => m.id === movieId)
        : lists.bestSeen?.id === movieId;

  const pickedIds = (list: MovieCardData[]) => list.map((m) => m.id);
  const inPicks = new Set([
    ...pickedIds(lists.top10),
    ...pickedIds(lists.worst3),
    ...(lists.bestSeen ? [lists.bestSeen.id] : []),
  ]);

  const renderRanked = (movies: MovieCardData[], pickType: YearTopPickType) => (
    <ol className="space-y-2">
      {movies.map((movie, index) => (
        <PickRow
          key={movie.id}
          movieId={movie.id}
          from={pickType}
          dragEnabled={picksEditable}
          rowDropZone={pickType === 'BEST_SEEN' ? undefined : pickType}
          isRefused={isRefused(pickType)}
          className="rounded-xl border border-border bg-card p-2 pr-3"
        >
          <span className="w-6 shrink-0 text-center font-mono text-sm text-muted-foreground tabular-nums">
            {index + 1}
          </span>
          <MovieThumb movie={movie} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{movie.title}</p>
            <p className="text-xs text-muted-foreground">{movieYear(movie)}</p>
          </div>
          {picksEditable && (
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Subir ${movie.title}`}
                disabled={isPending || index === 0}
                onClick={() =>
                  run(() =>
                    moveYearTopPickAction({ year, movieId: movie.id, pickType, direction: 'up' })
                  )
                }
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Bajar ${movie.title}`}
                disabled={isPending || index === movies.length - 1}
                onClick={() =>
                  run(() =>
                    moveYearTopPickAction({ year, movieId: movie.id, pickType, direction: 'down' })
                  )
                }
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Quitar ${movie.title}`}
                disabled={isPending}
                onClick={() =>
                  run(() => removeYearTopPickAction({ year, movieId: movie.id, pickType }))
                }
              >
                <X />
              </Button>
            </div>
          )}
        </PickRow>
      ))}
    </ol>
  );

  return (
    <div className="space-y-10">
      {/* Borrador */}
      <DropZone
        zone="DRAFT"
        enabled={picksEditable}
        dragging={dragging}
        isRefused={isRefused('DRAFT')}
        labelledBy="borrador"
        className="space-y-3"
      >
        <div className="flex items-center gap-2">
          <NotebookPen className="h-5 w-5 text-muted-foreground" aria-hidden />
          <h2 id="borrador" className="text-xl font-semibold text-foreground">
            Borrador
          </h2>
          <Badge variant="outline">{lists.drafts.length}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Anotá acá las películas que vas viendo en el año para no olvidarte. Es solo para
          vos: nadie más lo ve y no suma puntos.
        </p>
        {draftsEditable && (
          <MovieSearch
            excludedIds={pickedIds(lists.drafts)}
            disabled={isPending}
            onSelect={async (movie) => {
              const result = await addYearTopDraftAction({ year, movieId: movie.id });
              if (result.ok) {
                toast.success(`Guardada en el borrador: ${movie.title}`);
                router.refresh();
              }
              return result;
            }}
          />
        )}
        {lists.drafts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no anotaste nada.
          </p>
        ) : (
          <ul className="space-y-2">
            {lists.drafts.map((movie) => (
              <PickRow
                key={movie.id}
                movieId={movie.id}
                from="DRAFT"
                dragEnabled={picksEditable}
                isRefused={isRefused('DRAFT')}
                className="flex-wrap rounded-xl border border-border bg-card p-2 pr-3"
              >
                <MovieThumb movie={movie} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium text-foreground">{movie.title}</p>
                  <p className="text-xs text-muted-foreground">{movieYear(movie)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {picksEditable && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending || inList('TOP_10', movie.id)}
                        onClick={() =>
                          run(
                            () => addYearTopPickAction({ year, movieId: movie.id, pickType: 'TOP_10' }),
                            'Sumada al Top 10'
                          )
                        }
                      >
                        {inList('TOP_10', movie.id) ? '✓ Top 10' : 'Top 10'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending || inList('BEST_SEEN', movie.id)}
                        onClick={() =>
                          run(
                            () => addYearTopPickAction({ year, movieId: movie.id, pickType: 'BEST_SEEN' }),
                            'Elegida como mejor vista'
                          )
                        }
                      >
                        {inList('BEST_SEEN', movie.id) ? '✓ Mejor vista' : 'Mejor vista'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending || inList('WORST_3', movie.id)}
                        onClick={() =>
                          run(
                            () => addYearTopPickAction({ year, movieId: movie.id, pickType: 'WORST_3' }),
                            'Sumada a Peores'
                          )
                        }
                      >
                        {inList('WORST_3', movie.id) ? '✓ Peores' : 'Peores'}
                      </Button>
                    </>
                  )}
                  {draftsEditable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar ${movie.title} del borrador`}
                      disabled={isPending}
                      onClick={() => run(() => removeYearTopDraftAction({ year, movieId: movie.id }))}
                    >
                      <X />
                    </Button>
                  )}
                </div>
              </PickRow>
            ))}
          </ul>
        )}
      </DropZone>

      {/* Top 10 */}
      <DropZone
        zone="TOP_10"
        enabled={picksEditable}
        dragging={dragging}
        isRefused={isRefused('TOP_10')}
        labelledBy="top-10"
        className="space-y-3"
      >
        <div className="flex items-center gap-2">
          <h2 id="top-10" className="text-xl font-semibold text-foreground">
            Top 10
          </h2>
          <Badge variant="outline">{lists.top10.length}/10</Badge>
          {lists.top10.length === 10 && <Badge>Completo</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          Tus diez mejores en orden. La primera vale doble.
        </p>
        {picksEditable && lists.top10.length < 10 && (
          <MovieSearch
            excludedIds={[...pickedIds(lists.top10), ...pickedIds(lists.worst3)]}
            disabled={isPending}
            onSelect={selectForPick('TOP_10')}
          />
        )}
        {lists.top10.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no sumaste ninguna.
          </p>
        ) : (
          renderRanked(lists.top10, 'TOP_10')
        )}
      </DropZone>

      {/* Mejor vista */}
      <DropZone
        zone="BEST_SEEN"
        enabled={picksEditable}
        dragging={dragging}
        isRefused={isRefused('BEST_SEEN')}
        labelledBy="mejor-vista"
        className="space-y-3"
      >
        <h2 id="mejor-vista" className="text-xl font-semibold text-foreground">
          Mejor vista
        </h2>
        <p className="text-sm text-muted-foreground">
          La mejor película que viste este año, de cualquier año de estreno. Es opcional.
        </p>
        {picksEditable && (
          <MovieSearch
            excludedIds={lists.bestSeen ? [lists.bestSeen.id] : []}
            disabled={isPending}
            onSelect={selectForPick('BEST_SEEN')}
          />
        )}
        {lists.bestSeen ? (
          <PickRow
            as="div"
            movieId={lists.bestSeen.id}
            from="BEST_SEEN"
            dragEnabled={picksEditable}
            isRefused={isRefused('BEST_SEEN')}
            className="rounded-xl border border-border bg-card p-2 pr-3"
          >
            <MovieThumb movie={lists.bestSeen} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{lists.bestSeen.title}</p>
              <p className="text-xs text-muted-foreground">{movieYear(lists.bestSeen)}</p>
            </div>
            {picksEditable && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Quitar ${lists.bestSeen.title}`}
                disabled={isPending}
                onClick={() =>
                  run(() =>
                    removeYearTopPickAction({
                      year,
                      movieId: lists.bestSeen!.id,
                      pickType: 'BEST_SEEN',
                    })
                  )
                }
              >
                <X />
              </Button>
            )}
          </PickRow>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no elegiste ninguna.
          </p>
        )}
      </DropZone>

      {/* Peores */}
      <DropZone
        zone="WORST_3"
        enabled={picksEditable}
        dragging={dragging}
        isRefused={isRefused('WORST_3')}
        labelledBy="peores"
        className="space-y-3"
      >
        <div className="flex items-center gap-2">
          <h2 id="peores" className="text-xl font-semibold text-foreground">
            Peores
          </h2>
          <Badge variant="outline">{lists.worst3.length}/3</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          De una a tres, en orden. La primera es la peor y vale doble.
        </p>
        {picksEditable && lists.worst3.length < 3 && (
          <MovieSearch
            excludedIds={[...pickedIds(lists.worst3), ...pickedIds(lists.top10)]}
            disabled={isPending}
            onSelect={selectForPick('WORST_3')}
          />
        )}
        {lists.worst3.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no sumaste ninguna.
          </p>
        ) : (
          renderRanked(lists.worst3, 'WORST_3')
        )}
      </DropZone>

      {inPicks.size === 0 && !picksEditable && (
        <p className="text-sm text-muted-foreground">No cargaste ninguna lista este año.</p>
      )}
    </div>
  );
}
