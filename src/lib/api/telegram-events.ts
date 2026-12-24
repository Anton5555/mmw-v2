import { prisma } from '@/lib/db';
import { formatArgentinaTime } from '@/lib/utils/telegram';

const REMINDER_LEAD_MS = 60 * 60 * 1000;

/** Events on `dateKey` (YYYY-MM-DD, the Argentina date the caller means by "tomorrow"). */
export async function getTomorrowEvents(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number);

  return await prisma.event.findMany({
    where: {
      OR: [
        // Events for tomorrow this year
        {
          month,
          day,
          year,
        },
        // Recurring annual events for tomorrow
        {
          month,
          day,
          year: null,
        },
      ],
    },
    orderBy: [{ time: 'asc' }],
  });
}

/**
 * Events that start within the hour after `now`. 00:00 Argentina time is what
 * the calendar form saves when no time is chosen, so those are left out.
 */
export async function getEventsToRemind(now: Date) {
  const events = await prisma.event.findMany({
    where: {
      time: { gt: now, lte: new Date(now.getTime() + REMINDER_LEAD_MS) },
      year: { not: null },
      type: { in: ['DISCORD', 'IN_PERSON', 'OTHER'] },
    },
    orderBy: [{ time: 'asc' }],
  });

  // The filter above already excludes null times; this also narrows the type.
  return events.filter(
    (event): event is typeof event & { time: Date } =>
      event.time !== null && formatArgentinaTime(event.time) !== '00:00'
  );
}
