import { prisma } from '@/lib/db';
import { GetMonthEventsSchema } from '../validations/events';
import { cacheTag } from 'next/cache';
import type { Event } from '@generated/prisma/client';
import { discordUrlFor } from '@/lib/discord/client';
import { getNextOccurrenceKey } from '@/lib/utils/event-time';

export type CalendarEvent = Event & { discordUrl: string | null };

const withDiscordUrl = (event: Event): CalendarEvent => ({
  ...event,
  discordUrl: discordUrlFor(event),
});

export async function getMonthEvents({ month, year }: GetMonthEventsSchema) {
  'use cache';
  cacheTag('events');
  const events = await prisma.event.findMany({
    where: {
      month,
      OR: [{ year: year }, { year: null }],
    },
    orderBy: [{ day: 'asc' }, { month: 'asc' }, { year: 'asc' }],
  });
  return events.map(withDiscordUrl);
}

export async function getNextEvents(todayKey: string) {
  'use cache';
  cacheTag('events');
  const [year, month, day] = todayKey.split('-').map(Number);

  const events = await prisma.event.findMany({
    where: {
      OR: [
        { year: null },
        { year: { gt: year } },
        { year, month: { gt: month } },
        { year, month, day: { gte: day } },
      ],
    },
    // Order within a day; events without a time go last.
    orderBy: [{ time: 'asc' }],
  });

  // The limit applies to the next occurrences, which the database cannot order by.
  return events
    .map((event) => ({ event, key: getNextOccurrenceKey(event, todayKey) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(0, 5)
    .map(({ event }) => withDiscordUrl(event));
}
