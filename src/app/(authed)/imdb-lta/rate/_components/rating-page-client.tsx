'use client';

import { useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Sparkles,
  Star,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { markNotSeenAction } from '@/lib/actions/imdb-lta/mark-not-seen';
import { submitRatingAction } from '@/lib/actions/imdb-lta/submit-rating';
import { setWantToWatchAction } from '@/lib/actions/imdb-lta/set-want-to-watch';
import { useImdbLtaRateParams } from '@/lib/hooks/useImdbLtaRateParams';
import {
  IMDB_LTA_MIN_RATINGS_TO_QUALIFY,
  type ImdbLtaRatingFilter,
} from '@/lib/validations/imdb-lta';
import { useRouter } from 'next/navigation';
import { posterSrc } from '@/lib/poster-src';
import type { WatchBadge } from '@/lib/api/watch-providers';

export type RateMovieClient = {
  id: number;
  title: string;
  originalTitle: string;
  originalLanguage: string;
  releaseDate: string;
  posterUrl: string;
  imdbId: string;
  tmdbId: number | null;
  nominationCount: number;
  ratingCount: number;
  averageScore: number | null;
  userNominated: boolean;
  userScore: number | null;
  batchState: 'locked' | 'open' | 'released';
  userSkipped: boolean;
  userWantToWatch: boolean;
};

type RatingPageClientProps = {
  movies: RateMovieClient[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  counts: Record<ImdbLtaRatingFilter, number>;
  isRatingOpen: boolean;
  filter: ImdbLtaRatingFilter;
  onlyShort: boolean;
  /** Where to watch, by movie id. Only sent for Quiero ver and No vistas. */
  watchBadges?: Record<number, WatchBadge>;
};

const FILTERS: { key: ImdbLtaRatingFilter; label: string }[] = [
  { key: 'pending', label: 'Por votar' },
  { key: 'mine_done', label: 'Ya puntuadas' },
  { key: 'not_seen', label: 'No vistas' },
  { key: 'want_to_watch', label: 'Quiero ver' },
];

function filterHeading(filter: ImdbLtaRatingFilter) {
  switch (filter) {
    case 'mine_done':
      return 'Ya puntuadas';
    case 'not_seen':
      return 'No vistas';
    case 'want_to_watch':
      return 'Quiero ver';
    default:
      return 'Por votar';
  }
}

function emptyMessage(filter: ImdbLtaRatingFilter, onlyShort: boolean) {
  switch (filter) {
    case 'not_seen':
      return 'No marcaste ninguna como no vista.';
    case 'want_to_watch':
      return 'Todavía no marcaste ninguna como quiero ver.';
    case 'mine_done':
      return 'Todavía no puntuaste ninguna.';
    case 'pending':
      return onlyShort
        ? 'Ninguna pendiente se queda corta del ranking.'
        : 'No te falta puntuar ninguna.';
    default:
      return 'No hay películas en este filtro.';
  }
}

function formatAvg(avg: number | null) {
  if (avg === null) return null;
  return avg.toFixed(2);
}

function scoreButtonClass(score: number, currentScore: number | null) {
  const selected = score === currentScore;
  if (selected) {
    return 'border-yellow-400 bg-yellow-500/30 text-yellow-100 ring-1 ring-yellow-400/60';
  }
  // Traffic light: red → amber → green
  if (score <= 3) {
    return 'border-red-500/25 bg-red-950/20 text-red-200 hover:border-red-400 hover:bg-red-500/25';
  }
  if (score <= 6) {
    return 'border-border bg-zinc-900/80 text-zinc-200 hover:border-white/30 hover:bg-zinc-800';
  }
  if (score <= 8) {
    return 'border-amber-500/30 bg-amber-500/10 text-amber-200 hover:border-amber-400 hover:bg-amber-500/25';
  }
  return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:border-emerald-400 hover:bg-emerald-500/30';
}

function ScorePicker({
  movieId,
  disabled,
  currentScore,
  onScored,
}: {
  movieId: number;
  disabled: boolean;
  currentScore: number | null;
  onScored: () => void;
}) {
  const [pendingScore, setPendingScore] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleScore = (score: number) => {
    if (disabled || isPending) return;
    setPendingScore(score);
    startTransition(async () => {
      try {
        await submitRatingAction(movieId, score);
        toast.success(
          currentScore === null
            ? `${score}/10 guardado`
            : `Actualizado a ${score}/10`
        );
        onScored();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Error al guardar el puntaje'
        );
      } finally {
        setPendingScore(null);
      }
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-zinc-500">
        <span>
          {currentScore === null
            ? '¿Qué puntaje le ponés?'
            : `Tu puntaje: ${currentScore}/10 · tocá para cambiar`}
        </span>
        <span className="hidden sm:inline">0 · malísima ··· 10 · obra maestra</span>
      </div>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
        {Array.from({ length: 11 }, (_, score) => {
          const isThisPending = isPending && pendingScore === score;
          return (
            <button
              key={score}
              type="button"
              disabled={disabled || isPending}
              onClick={() => handleScore(score)}
              className={cn(
                'flex h-11 cursor-pointer items-center justify-center rounded-xl border font-mono text-sm font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 xl:h-11',
                score === 10 && 'col-span-2 sm:col-span-1',
                scoreButtonClass(score, currentScore)
              )}
            >
              {isThisPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                score
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WantToWatchButton({
  movieId,
  pinned,
  onChanged,
}: {
  movieId: number;
  pinned: boolean;
  onChanged: () => void;
}) {
  const [override, setOverride] = useState<boolean | null>(null);
  const [isPending, startTransition] = useTransition();
  const shownPinned = override ?? pinned;

  const toggle = () => {
    if (isPending) return;
    const next = !shownPinned;
    setOverride(next);
    startTransition(async () => {
      try {
        await setWantToWatchAction(movieId, next);
        toast.success(next ? 'Pasó a Quiero ver' : 'Volvió a No vistas');
        onChanged();
      } catch (error) {
        setOverride(null);
        toast.error(
          error instanceof Error ? error.message : 'No se pudo guardar'
        );
      }
    });
  };

  return (
    <button
      type="button"
      aria-pressed={shownPinned}
      aria-label={shownPinned ? 'Quitar de Quiero ver' : 'Marcar Quiero ver'}
      disabled={isPending}
      onClick={toggle}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1 rounded-sm border px-2.5 py-0.5 text-xs font-bold transition disabled:cursor-wait pointer-coarse:min-h-9 pointer-coarse:px-3',
        shownPinned
          ? 'border-yellow-400/70 bg-yellow-500/25 text-yellow-100'
          : 'border-white/15 bg-white/5 text-zinc-300 hover:border-yellow-400/50 hover:text-yellow-100'
      )}
    >
      {isPending ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <Eye className={cn('h-3 w-3', shownPinned && 'fill-current')} />
      )}
      Quiero ver
    </button>
  );
}

function MarkNotSeenButton({
  movieId,
  onChanged,
}: {
  movieId: number;
  onChanged: () => void;
}) {
  const [isPending, startTransition] = useTransition();

  const mark = () => {
    if (isPending) return;
    startTransition(async () => {
      try {
        await markNotSeenAction(movieId);
        toast.success('Pasó a No vistas');
        onChanged();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'No se pudo guardar'
        );
      }
    });
  };

  return (
    <Button
      type="button"
      variant="outline"
      aria-label="Mandar a No vistas"
      className="h-9 w-full border-white/15 bg-zinc-900/70 text-xs text-zinc-200 hover:bg-zinc-800"
      disabled={isPending}
      onClick={mark}
    >
      {isPending ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      ) : (
        <EyeOff className="mr-2 h-4 w-4" />
      )}
      No la vi
    </Button>
  );
}

const MAX_WATCH_LOGOS = 5;

function WatchLogo({
  provider,
}: {
  provider: WatchBadge['providers'][number];
}) {
  const mineRing = provider.isMine ? 'ring-2 ring-yellow-500' : '';
  const title = provider.isMine
    ? `En tus servicios: ${provider.name}`
    : provider.name;

  return provider.logoPath ? (
    <Image
      src={`https://image.tmdb.org/t/p/w92${provider.logoPath}`}
      alt={provider.name}
      title={title}
      width={24}
      height={24}
      className={`size-6 rounded-md ${mineRing}`}
    />
  ) : (
    <span
      title={title}
      className={`flex h-6 items-center rounded-md border border-border px-1.5 text-[10px] text-zinc-300 ${mineRing}`}
    >
      {provider.name}
    </span>
  );
}

function WatchBadgeRow({
  movieId,
  badge,
}: {
  movieId: number;
  badge: WatchBadge;
}) {
  // The member's services are never cut by the cap; others fill up to the cap.
  const mine = badge.providers.filter((provider) => provider.isMine);
  const others = badge.providers.filter((provider) => !provider.isMine);
  const shownOthers = others.slice(
    0,
    Math.max(MAX_WATCH_LOGOS - mine.length, 0)
  );
  const extra = others.length - shownOthers.length;

  if (mine.length + shownOthers.length === 0) {
    if (!badge.rentOnly) return null;
    return (
      <Link
        href={`/imdb-lta/movie/${movieId}`}
        className="inline-block text-xs text-zinc-400 underline-offset-2 hover:text-yellow-400 hover:underline"
      >
        Ver dónde alquilarla
      </Link>
    );
  }

  // Dim the rest only when there is a group of the member's own to tell apart.
  const dimOthers = mine.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-zinc-500">Dónde verla</span>
      <ul className="flex items-center gap-1">
        {mine.map((provider) => (
          <li key={provider.id}>
            <WatchLogo provider={provider} />
          </li>
        ))}
        {mine.length > 0 && others.length > 0 && (
          <li
            aria-hidden="true"
            data-testid="watch-divider"
            className="mx-1 h-5 w-px bg-border"
          />
        )}
        {shownOthers.map((provider) => (
          <li key={provider.id} className={dimOthers ? 'opacity-60' : undefined}>
            <WatchLogo provider={provider} />
          </li>
        ))}
        {extra > 0 && (
          <li
            className={`text-xs font-bold text-zinc-400 ${dimOthers ? 'opacity-60' : ''}`}
          >
            +{extra}
          </li>
        )}
      </ul>
    </div>
  );
}

function MovieRateCard({
  movie,
  watchBadge,
  isRatingOpen,
  showPicker,
  allowNotSeen,
  onScored,
}: {
  movie: RateMovieClient;
  watchBadge?: WatchBadge;
  isRatingOpen: boolean;
  showPicker: boolean;
  allowNotSeen: boolean;
  onScored: () => void;
}) {
  const src = posterSrc(movie.posterUrl);
  const year = (() => {
    try {
      return new Date(movie.releaseDate).getFullYear();
    } catch {
      return null;
    }
  })();
  const avg = formatAvg(movie.averageScore);
  const showOriginalTitle =
    movie.originalTitle &&
    movie.originalTitle.trim().toLowerCase() !==
      movie.title.trim().toLowerCase();

  return (
    <div className="relative overflow-hidden rounded-3xl border border-border bg-zinc-950/90 shadow-lg">
      {src && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-28 opacity-20 blur-2xl"
          style={{
            backgroundImage: `url(${src})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      )}

      <div className="relative space-y-4 p-4 sm:p-5 xl:p-6">
        <div className="flex gap-4 xl:gap-5">
          <Link
            href={`/imdb-lta/movie/${movie.id}`}
            aria-label={`Ver ficha de ${movie.title}`}
            className="relative aspect-2/3 w-20 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-zinc-900 shadow-md transition-colors hover:border-yellow-400/60 sm:w-24 lg:w-32 xl:w-40 2xl:w-48"
          >
            {src ? (
              <Image
                src={src}
                alt={movie.title}
                fill
                className="object-cover"
                sizes="(min-width: 1536px) 192px, (min-width: 1280px) 160px, (min-width: 1024px) 128px, 96px"
                unoptimized
              />
            ) : (
              <div className="flex h-full items-center justify-center">
                <Film className="h-7 w-7 text-zinc-700" />
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1 space-y-2">
            {movie.userNominated && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-yellow-500/30 bg-yellow-500/10 px-2 py-0.5 text-xs font-bold text-yellow-300">
                <Sparkles className="h-3 w-3" />
                La nominaste vos
              </span>
            )}

            <div>
              <h3 className="text-base font-black uppercase italic leading-tight tracking-tight sm:text-lg xl:text-xl">
                <Link
                  href={`/imdb-lta/movie/${movie.id}`}
                  className="hover:text-yellow-400"
                >
                  {movie.title}
                </Link>
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                {showOriginalTitle && (
                  <span className="italic text-zinc-500">
                    {movie.originalTitle}
                  </span>
                )}
                {showOriginalTitle && year && <span>·</span>}
                {year && <span className="font-mono">{year}</span>}
                {movie.imdbId && (
                  <>
                    <span>·</span>
                    <a
                      href={`https://www.imdb.com/title/${movie.imdbId}/`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-zinc-400 hover:text-yellow-400"
                    >
                      IMDb
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {!isRatingOpen && avg !== null && (
                <span className="inline-flex items-center gap-1 rounded-sm border border-yellow-500/35 bg-yellow-500/10 px-2.5 py-0.5 text-[10px] font-bold text-yellow-300">
                  <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                  {avg} / 10
                </span>
              )}
              {!isRatingOpen && (
                <span className="rounded-sm border border-border bg-zinc-900/80 px-2.5 py-0.5 text-[10px] font-bold text-zinc-400">
                  {movie.ratingCount}{' '}
                  {movie.ratingCount === 1 ? 'puntaje' : 'puntajes'}
                </span>
              )}
              {!isRatingOpen &&
                movie.ratingCount >= IMDB_LTA_MIN_RATINGS_TO_QUALIFY && (
                  <span className="rounded-sm border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    Entra al ranking
                  </span>
                )}
              {movie.userScore !== null && (
                <span className="rounded-sm border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-zinc-200">
                  Vos: {movie.userScore}/10
                </span>
              )}
              {movie.batchState === 'open' && (
                <span className="rounded-sm border border-yellow-500/35 bg-yellow-500/10 px-2.5 py-0.5 text-[10px] font-bold text-yellow-300">
                  Lote actual
                </span>
              )}
              {movie.userSkipped && movie.userScore === null && (
                <span className="rounded-sm border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                  No vista
                </span>
              )}
              {movie.userSkipped &&
                movie.userScore === null &&
                (isRatingOpen ? (
                  <WantToWatchButton
                    movieId={movie.id}
                    pinned={movie.userWantToWatch}
                    onChanged={onScored}
                  />
                ) : (
                  movie.userWantToWatch && (
                    <span className="inline-flex items-center gap-1 rounded-sm border border-yellow-400/70 bg-yellow-500/25 px-2.5 py-0.5 text-xs font-bold text-yellow-100">
                      <Eye className="h-3 w-3 fill-current" />
                      Quiero ver
                    </span>
                  )
                ))}
            </div>

            {watchBadge && (
              <WatchBadgeRow movieId={movie.id} badge={watchBadge} />
            )}
          </div>
        </div>

        {showPicker && isRatingOpen ? (
          <div className="space-y-2">
            <ScorePicker
              movieId={movie.id}
              disabled={!isRatingOpen}
              currentScore={movie.userScore}
              onScored={onScored}
            />
            {allowNotSeen ? (
              <MarkNotSeenButton movieId={movie.id} onChanged={onScored} />
            ) : null}
          </div>
        ) : movie.userScore !== null ? (
          <p className="rounded-xl border border-emerald-500/20 bg-emerald-950/30 px-3 py-2 text-sm font-bold text-emerald-300">
            Tu puntaje: {movie.userScore}/10
          </p>
        ) : !isRatingOpen ? (
          <p className="text-xs text-zinc-500">Los puntajes ya están cerrados.</p>
        ) : null}
      </div>
    </div>
  );
}

export function RatingPageClient({
  movies,
  pagination,
  counts,
  isRatingOpen,
  filter,
  onlyShort,
  watchBadges,
}: RatingPageClientProps) {
  const { setParams } = useImdbLtaRateParams();
  const router = useRouter();

  const showPicker = isRatingOpen;
  const listTotal =
    filter === 'pending' && onlyShort ? pagination.total : counts[filter];

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex items-baseline gap-2.5">
          <span className="rounded-sm bg-yellow-500/15 px-2.5 py-0.5 text-xs font-bold text-yellow-400">
            Revisar
          </span>
          <span className="text-xs text-zinc-500">
            Cambiá puntajes · también del lote actual
          </span>
        </div>
        <h1 className="text-2xl font-black uppercase italic tracking-tight sm:text-3xl">
          Tus puntajes
        </h1>
        <p className="max-w-2xl text-sm text-zinc-400">
          Pendientes, lo que ya puntuaste y lo que marcaste como no vista. Las
          del lote de ahora se votan en{' '}
          <Link href="/imdb-lta/lote" className="text-yellow-400 underline">
            Lote actual
          </Link>
          .
        </p>
      </header>

      {isRatingOpen && (
        <Link
          href="/imdb-lta/lote"
          className="group flex items-center justify-between gap-3 overflow-hidden rounded-2xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3.5 text-yellow-100 transition hover:bg-yellow-500/20"
        >
          <div>
            <p className="text-sm font-black uppercase tracking-wide">
              Volver al lote actual
            </p>
            <p className="text-xs text-yellow-200/70">
              Votá de a una · dura ~2 días
            </p>
          </div>
          <ArrowRight className="h-5 w-5 transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5" />
        </Link>
      )}

      <div role="tablist" aria-label="Filtros de puntajes" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const selected = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() =>
                setParams({
                  filter: f.key,
                  page: 1,
                  short: f.key === 'pending' ? onlyShort : false,
                })
              }
              className={cn(
                'cursor-pointer rounded-sm px-3 py-1.5 text-xs font-bold transition',
                selected
                  ? 'bg-yellow-500 text-black'
                  : 'border border-border bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              )}
            >
              {f.label}{' '}
              <span
                className={cn(
                  'font-mono',
                  selected ? 'text-black/70' : 'text-zinc-500'
                )}
              >
                {counts[f.key]}
              </span>
            </button>
          );
        })}
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-widest text-zinc-300">
            {filterHeading(filter)}{' '}
            <span className="font-mono text-zinc-500">({listTotal})</span>
          </h2>
          {filter === 'pending' && (
            <div className="mt-2 space-y-2">
              <button
                type="button"
                aria-pressed={onlyShort}
                onClick={() =>
                  setParams({
                    filter: 'pending',
                    short: !onlyShort,
                    page: 1,
                  })
                }
                className={cn(
                  'cursor-pointer rounded-sm px-3 py-1 text-xs font-bold transition',
                  onlyShort
                    ? 'border border-yellow-400/60 bg-yellow-500/20 text-yellow-100'
                    : 'border border-border bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                )}
              >
                Solo las que no llegan al ranking
              </button>
              <p className="text-xs text-zinc-500">
                Una película entra al ranking cuando tiene al menos{' '}
                {IMDB_LTA_MIN_RATINGS_TO_QUALIFY} puntajes. Si tiene menos, no
                aparece aunque tenga buen promedio. Tu voto en estas cuenta
                doble. Si no la viste, «No la vi» la manda a No vistas.
              </p>
            </div>
          )}
          {filter === 'not_seen' && (
            <p className="mt-1 text-xs text-zinc-500">
              Las marcaste como no vistas, también las del lote de ahora. El
              ojo las manda a Quiero ver. Si las ves, el puntaje las saca de
              acá.
            </p>
          )}
          {filter === 'want_to_watch' && (
            <p className="mt-1 text-xs text-zinc-500">
              Las no vistas que marcaste con el ojo, la más nueva arriba.
              Sacále el ojo para volverla a No vistas, o poné un puntaje y
              desaparece de las dos.
            </p>
          )}
          {filter === 'mine_done' && (
            <p className="mt-1 text-xs text-zinc-500">
              Podés cambiar el número cuando quieras mientras la votación esté
              abierta.
            </p>
          )}
        </div>

        {movies.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border px-6 py-16 text-center">
            <Film className="mx-auto mb-4 h-10 w-10 text-zinc-600" />
            <p className="text-sm text-zinc-400">
              {emptyMessage(filter, onlyShort)}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2 xl:gap-4">
            {movies.map((movie) => (
              <MovieRateCard
                key={movie.id}
                movie={movie}
                watchBadge={
                  filter === 'want_to_watch' || filter === 'not_seen'
                    ? watchBadges?.[movie.id]
                    : undefined
                }
                isRatingOpen={isRatingOpen}
                showPicker={showPicker}
                allowNotSeen={filter === 'pending' && isRatingOpen}
                onScored={() => router.refresh()}
              />
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              variant="outline"
              disabled={pagination.page <= 1}
              onClick={() => setParams({ page: pagination.page - 1 })}
              className="border-border bg-zinc-900"
            >
              Anterior
            </Button>
            <span className="font-mono text-xs text-zinc-500">
              {pagination.page} / {pagination.totalPages}
            </span>
            <Button
              variant="outline"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setParams({ page: pagination.page + 1 })}
              className="border-border bg-zinc-900"
            >
              Siguiente
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
