import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { MemberEventTime } from '@/components/shared/member-time';
import { AppImage } from '@/components/ui/app-image';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { HomeNowItem } from '@/lib/home/now';
import { posterSrc } from '@/lib/poster-src';
import { argentinaClock, eventInstant } from '@/lib/utils/argentina-time';
import { hasChosenTime } from '@/lib/utils/event-time';

type ItemOf<K extends HomeNowItem['kind']> = Extract<HomeNowItem, { kind: K }>;

function Kicker() {
  return (
    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
      Ahora
    </p>
  );
}

const titleClass = 'break-words text-2xl font-bold leading-tight text-foreground';

function LoteNow({ lote }: ItemOf<'lote'>) {
  const { batchNumber, movies, doneCount, total } = lote;
  const percent = Math.min(100, (doneCount / total) * 100);

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Kicker />
        <h2 className={titleClass}>Lote #{batchNumber}</h2>
      </div>

      <ul className="flex snap-x gap-3 overflow-x-auto p-px pb-2">
        {movies.map((movie) => (
          <li
            key={movie.id}
            className="w-20 shrink-0 snap-start sm:w-0 sm:min-w-0 sm:max-w-24 sm:flex-1"
          >
            <Link
              href="/imdb-lta/lote"
              aria-label={movie.title}
              className="relative block aspect-[2/3] overflow-hidden rounded-sm bg-secondary ring-1 ring-border transition-shadow hover:ring-primary/70"
            >
              {movie.posterUrl && (
                <AppImage
                  src={posterSrc(movie.posterUrl)}
                  alt={movie.title}
                  fill
                  sizes="96px"
                  loading="eager"
                  className="object-cover"
                />
              )}
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full space-y-2 sm:max-w-sm">
          <p className="text-sm text-foreground">
            Votaste {doneCount} de {total}
          </p>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={doneCount}
            aria-label="Tu progreso en el lote"
            className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <Link href="/imdb-lta/lote">Votar el lote</Link>
        </Button>
      </div>
    </div>
  );
}

function EventNow({ event, dateKey, isToday }: ItemOf<'event'>) {
  // A date-only key parses as local midnight, so the day never shifts.
  const date = parseISO(dateKey);

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 gap-4">
        <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-background">
          <span className="text-xs font-medium uppercase leading-none text-muted-foreground">
            {format(date, 'MMM', { locale: es })}
          </span>
          <span className="mt-1 text-2xl font-semibold leading-none tabular-nums text-foreground">
            {format(date, 'dd')}
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <Kicker />
          <h2 className={titleClass}>{event.title}</h2>
          <p className="text-sm font-medium text-foreground">
            {isToday ? 'Hoy' : 'Mañana'}
            {hasChosenTime(event.time) && (
              <>
                {' · '}
                <MemberEventTime
                  date={eventInstant({ year: event.year, time: event.time }, dateKey)}
                  argentina={`${argentinaClock(event.time)} hs (hora argentina)`}
                />
              </>
            )}
          </p>
          {event.description && (
            <p className="line-clamp-2 break-words text-sm text-muted-foreground">
              {event.description}
            </p>
          )}
        </div>
      </div>
      <Button asChild className="w-full shrink-0 sm:w-auto">
        {event.discordUrl ? (
          <a href={event.discordUrl} target="_blank" rel="noopener noreferrer">
            Abrir en Discord
          </a>
        ) : (
          <Link href="/calendar">Ver calendario</Link>
        )}
      </Button>
    </div>
  );
}

function ListNow({ list }: ItemOf<'list'>) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-sm bg-secondary ring-1 ring-border sm:w-56">
        {list.imgUrl && (
          <AppImage
            src={list.imgUrl}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, 224px"
            loading="eager"
            fetchPriority="high"
            className="object-cover"
          />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <Kicker />
        <h2 className={titleClass}>{list.name}</h2>
        <p className="text-sm text-muted-foreground">
          Todavía no agregaste ninguna película.
        </p>
      </div>
      <Button asChild className="w-full shrink-0 sm:w-auto">
        <Link href={`/lists/${list.id}`}>Agregar películas</Link>
      </Button>
    </div>
  );
}

export function HomeNow({ now }: { now: HomeNowItem }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
      {now.kind === 'lote' ? (
        <LoteNow {...now} />
      ) : now.kind === 'event' ? (
        <EventNow {...now} />
      ) : (
        <ListNow {...now} />
      )}
    </div>
  );
}

/** The card's kind is not known yet, so this takes a middle height. */
export function HomeNowSkeleton() {
  return <Skeleton className="h-64 w-full rounded-xl sm:h-48" />;
}
