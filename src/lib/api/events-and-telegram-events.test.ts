import { cacheTag } from 'next/cache';
import { describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ event: { findMany: vi.fn() } }));
vi.mock('@/lib/db', () => ({ prisma: db }));

import { getMonthEvents, getNextEvents } from './events';
import { getTomorrowEvents } from './telegram-events';
import { getArgentinaDateKey } from '@/lib/utils/daily-recommendation';

const event = (id: string, month: number, day: number, year: number | null) => ({ id, month, day, year });

describe('getMonthEvents', () => {
  it('returns events of that month for the given year plus recurring (year-less) ones, tagged for cache invalidation', async () => {
    db.event.findMany.mockResolvedValue([{ id: 'a' }]);

    await expect(getMonthEvents({ month: 3, year: 2026 })).resolves.toEqual([{ id: 'a', discordUrl: null }]);

    expect(db.event.findMany).toHaveBeenCalledWith({
      where: { month: 3, OR: [{ year: 2026 }, { year: null }] },
      orderBy: [{ day: 'asc' }, { month: 'asc' }, { year: 'asc' }],
    });
    expect(cacheTag).toHaveBeenCalledWith('events');
  });
});

describe('getNextEvents', () => {
  /** The ids returned when the query yields `rows` and today is `todayKey`. */
  async function nextIds(rows: ReturnType<typeof event>[], todayKey = '2026-12-29') {
    db.event.findMany.mockResolvedValue(rows);
    return (await getNextEvents(todayKey)).map((e) => e.id);
  }

  it('returns a yearly event that falls next year', async () => {
    await expect(nextIds([event('yearly-march', 3, 5, null)])).resolves.toEqual(['yearly-march']);
  });

  it('puts an event of this week first, ahead of many next-year events, and returns at most 5', async () => {
    const rows = [
      event('dated-jan', 1, 10, 2027),
      event('yearly-feb', 2, 10, null),
      event('dated-mar', 3, 10, 2027),
      event('yearly-apr', 4, 10, null),
      event('dated-may', 5, 10, 2027),
      event('yearly-jun', 6, 10, null),
      event('this-week', 12, 31, 2026),
    ];

    await expect(nextIds(rows)).resolves.toEqual([
      'this-week',
      'dated-jan',
      'yearly-feb',
      'dated-mar',
      'yearly-apr',
    ]);
  });

  it('puts a yearly event of today first and sends one of yesterday to next year', async () => {
    const rows = [
      event('yesterday', 12, 28, null),
      event('next-november', 11, 1, 2027),
      event('today', 12, 29, null),
    ];

    await expect(nextIds(rows)).resolves.toEqual(['today', 'next-november', 'yesterday']);
  });

  it('still counts today as today at 22:00 in Argentina', async () => {
    const todayKey = getArgentinaDateKey(new Date('2026-12-30T01:00:00Z'));
    const rows = [event('tomorrow', 12, 30, null), event('today', 12, 29, null)];

    await expect(nextIds(rows, todayKey)).resolves.toEqual(['today', 'tomorrow']);
  });

  it('keeps the query order for events on the same day and tags the cache', async () => {
    const rows = [event('first', 1, 2, null), event('second', 1, 2, 2027), event('third', 1, 2, null)];

    await expect(nextIds(rows)).resolves.toEqual(['first', 'second', 'third']);
    expect(cacheTag).toHaveBeenCalledWith('events');
  });
});

describe('getTomorrowEvents (UTC-3 calendar)', () => {
  /** Query for the day after the given UTC instant and return the (year, month, day) used. */
  async function queriedTomorrow(utcIso: string) {
    db.event.findMany.mockResolvedValue([]);
    await getTomorrowEvents(getArgentinaDateKey(new Date(utcIso), 1));
    const [dated, recurring] = db.event.findMany.mock.calls.at(-1)![0].where.OR;
    expect(recurring).toEqual({ month: dated.month, day: dated.day, year: null });
    return { year: dated.year, month: dated.month, day: dated.day };
  }

  it('queries the date it is given', async () => {
    db.event.findMany.mockResolvedValue([]);
    await getTomorrowEvents('2027-01-09');
    expect(db.event.findMany.mock.calls.at(-1)![0].where.OR).toEqual([
      { month: 1, day: 9, year: 2027 },
      { month: 1, day: 9, year: null },
    ]);
  });

  it('uses the Argentina date at the cron run time (01:00 UTC is still the previous evening)', async () => {
    // 2026-03-05T01:00Z is 22:00 on 4 March in UTC-3, so "tomorrow" is 5 March.
    await expect(queriedTomorrow('2026-03-05T01:00:00Z')).resolves.toEqual({ year: 2026, month: 3, day: 5 });
  });

  it('switches to the next day once it is midnight in UTC-3 (03:00 UTC)', async () => {
    await expect(queriedTomorrow('2026-03-05T03:00:00Z')).resolves.toEqual({ year: 2026, month: 3, day: 6 });
  });

  it.each([
    ['end of month', '2026-04-30T12:00:00Z', { year: 2026, month: 5, day: 1 }],
    ['end of year', '2026-12-31T12:00:00Z', { year: 2027, month: 1, day: 1 }],
    ['end of February (non-leap)', '2026-02-28T12:00:00Z', { year: 2026, month: 3, day: 1 }],
    ['end of February (leap year)', '2028-02-28T12:00:00Z', { year: 2028, month: 2, day: 29 }],
    ['leap day', '2028-02-29T12:00:00Z', { year: 2028, month: 3, day: 1 }],
  ])('rolls over correctly at %s', async (_label, now, expected) => {
    await expect(queriedTomorrow(now)).resolves.toEqual(expected);
  });
});
