'use client';

import { useTransition } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Film, NotebookPen, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MovieSearch } from '@/components/movie-search';
import { addYearTopPickAction } from '@/lib/actions/year-tops/add-pick';
import { removeYearTopPickAction } from '@/lib/actions/year-tops/remove-pick';
import { moveYearTopPickAction } from '@/lib/actions/year-tops/move-pick';
import { addYearTopDraftAction } from '@/lib/actions/year-tops/add-draft';
import { removeYearTopDraftAction } from '@/lib/actions/year-tops/remove-draft';
import type { MovieCardData } from '@/lib/api/movies';
import type { MyYearTop } from '@/lib/api/year-top-submission';
import type { ListActionResult } from '@/lib/lists/action-result';
import { posterSrc } from '@/lib/poster-src';
import type { YearTopPickType } from '@generated/prisma/client';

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

  const inList = (pickType: YearTopPickType, movieId: number) =>
    pickType === 'TOP_10'
      ? data.top10.some((m) => m.id === movieId)
      : pickType === 'WORST_3'
        ? data.worst3.some((m) => m.id === movieId)
        : data.bestSeen?.id === movieId;

  const pickedIds = (list: MovieCardData[]) => list.map((m) => m.id);
  const inPicks = new Set([
    ...pickedIds(data.top10),
    ...pickedIds(data.worst3),
    ...(data.bestSeen ? [data.bestSeen.id] : []),
  ]);

  const renderRanked = (movies: MovieCardData[], pickType: YearTopPickType) => (
    <ol className="space-y-2">
      {movies.map((movie, index) => (
        <li
          key={movie.id}
          className="flex items-center gap-3 rounded-xl border border-border bg-card p-2 pr-3"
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
        </li>
      ))}
    </ol>
  );

  return (
    <div className="space-y-10">
      {/* Borrador */}
      <section aria-labelledby="borrador" className="space-y-3">
        <div className="flex items-center gap-2">
          <NotebookPen className="h-5 w-5 text-muted-foreground" aria-hidden />
          <h2 id="borrador" className="text-xl font-semibold text-foreground">
            Borrador
          </h2>
          <Badge variant="outline">{data.drafts.length}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Anotá acá las películas que vas viendo en el año para no olvidarte. Es solo para
          vos: nadie más lo ve y no suma puntos.
        </p>
        {draftsEditable && (
          <MovieSearch
            excludedIds={pickedIds(data.drafts)}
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
        {data.drafts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no anotaste nada.
          </p>
        ) : (
          <ul className="space-y-2">
            {data.drafts.map((movie) => (
              <li
                key={movie.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-2 pr-3"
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
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Top 10 */}
      <section aria-labelledby="top-10" className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 id="top-10" className="text-xl font-semibold text-foreground">
            Top 10
          </h2>
          <Badge variant="outline">{data.top10.length}/10</Badge>
          {data.top10.length === 10 && <Badge>Completo</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          Tus diez mejores en orden. La primera vale doble.
        </p>
        {picksEditable && data.top10.length < 10 && (
          <MovieSearch
            excludedIds={[...pickedIds(data.top10), ...pickedIds(data.worst3)]}
            disabled={isPending}
            onSelect={selectForPick('TOP_10')}
          />
        )}
        {data.top10.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no sumaste ninguna.
          </p>
        ) : (
          renderRanked(data.top10, 'TOP_10')
        )}
      </section>

      {/* Mejor vista */}
      <section aria-labelledby="mejor-vista" className="space-y-3">
        <h2 id="mejor-vista" className="text-xl font-semibold text-foreground">
          Mejor vista
        </h2>
        <p className="text-sm text-muted-foreground">
          La mejor película que viste este año, de cualquier año de estreno. Es opcional.
        </p>
        {picksEditable && (
          <MovieSearch
            excludedIds={data.bestSeen ? [data.bestSeen.id] : []}
            disabled={isPending}
            onSelect={selectForPick('BEST_SEEN')}
          />
        )}
        {data.bestSeen ? (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-2 pr-3">
            <MovieThumb movie={data.bestSeen} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{data.bestSeen.title}</p>
              <p className="text-xs text-muted-foreground">{movieYear(data.bestSeen)}</p>
            </div>
            {picksEditable && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Quitar ${data.bestSeen.title}`}
                disabled={isPending}
                onClick={() =>
                  run(() =>
                    removeYearTopPickAction({
                      year,
                      movieId: data.bestSeen!.id,
                      pickType: 'BEST_SEEN',
                    })
                  )
                }
              >
                <X />
              </Button>
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no elegiste ninguna.
          </p>
        )}
      </section>

      {/* Peores */}
      <section aria-labelledby="peores" className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 id="peores" className="text-xl font-semibold text-foreground">
            Peores
          </h2>
          <Badge variant="outline">{data.worst3.length}/3</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          De una a tres, en orden. La primera es la peor y vale doble.
        </p>
        {picksEditable && data.worst3.length < 3 && (
          <MovieSearch
            excludedIds={[...pickedIds(data.worst3), ...pickedIds(data.top10)]}
            disabled={isPending}
            onSelect={selectForPick('WORST_3')}
          />
        )}
        {data.worst3.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Todavía no sumaste ninguna.
          </p>
        ) : (
          renderRanked(data.worst3, 'WORST_3')
        )}
      </section>

      {inPicks.size === 0 && !picksEditable && (
        <p className="text-sm text-muted-foreground">No cargaste ninguna lista este año.</p>
      )}
    </div>
  );
}
