import type { CalendarEvent } from '@/lib/api/events';
import type { OpenBatchHomeSummary } from '@/lib/api/imdb-lta-batches';
import type { OpenListToFill } from '@/lib/api/lists';
import { dateKeyToUTCDate } from '@/lib/utils/daily-recommendation';
import { getNextOccurrenceKey } from '@/lib/utils/event-time';

/** The one thing at the top of /home that a member can act on now. */
export type HomeNowItem =
  | { kind: 'lote'; lote: OpenBatchHomeSummary }
  | { kind: 'event'; event: CalendarEvent; dateKey: string; isToday: boolean }
  | { kind: 'list'; list: OpenListToFill };

const DAY_MS = 24 * 60 * 60 * 1000;

const isGreeting = ({ type }: CalendarEvent) =>
  type === 'BIRTHDAY' || type === 'ANNIVERSARY';

/**
 * A lote with votes missing, else an event of today or tomorrow (Argentina
 * dates), else an open list the member added nothing to, else nothing.
 * `events` come in the order of "Próximos eventos".
 */
export function pickHomeNow({
  lote,
  events,
  openList,
  todayKey,
}: {
  lote: OpenBatchHomeSummary | null;
  events: CalendarEvent[];
  openList: OpenListToFill | null;
  todayKey: string;
}): HomeNowItem | null {
  if (lote && lote.doneCount < lote.total) return { kind: 'lote', lote };

  const tomorrowKey = new Date(dateKeyToUTCDate(todayKey).getTime() + DAY_MS)
    .toISOString()
    .slice(0, 10);
  // The sort is stable: ties keep the given order.
  const [next] = events
    .map((event) => ({ event, dateKey: getNextOccurrenceKey(event, todayKey) }))
    .filter(({ dateKey }) => dateKey === todayKey || dateKey === tomorrowKey)
    .sort(
      (a, b) =>
        a.dateKey.localeCompare(b.dateKey) ||
        Number(isGreeting(a.event)) - Number(isGreeting(b.event))
    );
  if (next) {
    return { kind: 'event', ...next, isToday: next.dateKey === todayKey };
  }

  return openList ? { kind: 'list', list: openList } : null;
}

export const NEWEST_LISTS = 5;

/**
 * The home row out of all published lists, newest first: the newest ones and
 * one of the rest to rediscover, the next one each day.
 */
export function pickHomeLists<T>(
  lists: readonly T[],
  todayKey: string
): { newest: T[]; older: T | undefined } {
  const rest = lists.slice(NEWEST_LISTS);
  const day = dateKeyToUTCDate(todayKey).getTime() / DAY_MS;
  return {
    newest: lists.slice(0, NEWEST_LISTS),
    older: rest[day % rest.length],
  };
}
