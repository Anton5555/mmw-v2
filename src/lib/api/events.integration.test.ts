import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createUser } from '../../../tests/integration/factories';
import { getMonthEvents, getNextEvents } from './events';

beforeEach(async () => {
  await resetDatabase();
});

describe('Discord columns on Event', () => {
  it('are read back with the link for a synced event', async () => {
    const user = await createUser();
    await prisma.event.create({
      data: {
        id: 'e1',
        title: 'Cine',
        month: 3,
        day: 5,
        year: 2099,
        type: 'DISCORD',
        time: new Date('2099-03-05T23:00:00Z'),
        createdBy: user.id,
        discordSync: true,
        discordEventId: 'd1',
        discordSyncFailed: true,
      },
    });

    const [event] = await getMonthEvents({ month: 3, year: 2099 });
    expect(event).toMatchObject({
      discordSync: true,
      discordEventId: 'd1',
      discordSyncFailed: true,
      discordUrl: expect.stringMatching(/^https:\/\/discord\.com\/events\/[^/]+\/d1$/),
    });
  });
});

describe('getNextEvents', () => {
  it('leaves out past dated events and returns the rest by next occurrence', async () => {
    const user = await createUser();
    const rows: [id: string, month: number, day: number, year: number | null][] = [
      ['past-year', 12, 31, 2025],
      ['past-month', 3, 5, 2026],
      ['past-day', 12, 28, 2026],
      ['next-year', 2, 1, 2027],
      ['yearly', 1, 15, null],
      ['later', 12, 30, 2026],
      ['today', 12, 29, 2026],
    ];
    await prisma.event.createMany({
      data: rows.map(([id, month, day, year]) => ({
        id,
        title: 'Cine',
        month,
        day,
        year,
        type: 'OTHER' as const,
        createdBy: user.id,
      })),
    });

    const events = await getNextEvents('2026-12-29');

    expect(events.map((e) => e.id)).toEqual(['today', 'later', 'yearly', 'next-year']);
  });
});
