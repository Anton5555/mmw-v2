import { prisma } from '@/lib/db';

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
