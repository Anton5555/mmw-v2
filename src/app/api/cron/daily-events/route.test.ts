import { revalidateTag } from 'next/cache';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getTomorrowEvents: vi.fn(),
  sendTelegramMessage: vi.fn(),
  calculateAndSaveDailyRecommendation: vi.fn(),
  withMonitor: vi.fn(),
  // Stands in for the ImdbLtaNotification table behind the send-once claim.
  claims: new Set<string>(),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    imdbLtaNotification: {
      create: async ({ data }: { data: { key: string } }) => {
        if (mocks.claims.has(data.key)) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        mocks.claims.add(data.key);
      },
      deleteMany: async ({ where }: { where: { key: string } }) => {
        mocks.claims.delete(where.key);
      },
    },
  },
}));

vi.mock('@sentry/nextjs', () => ({ withMonitor: mocks.withMonitor }));

vi.mock('@/lib/api/telegram-events', () => ({ getTomorrowEvents: mocks.getTomorrowEvents }));
vi.mock('@/lib/api/calculate-daily-recommendation', () => ({
  calculateAndSaveDailyRecommendation: mocks.calculateAndSaveDailyRecommendation,
}));
vi.mock('@/lib/utils/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/telegram')>()),
  sendTelegramMessage: mocks.sendTelegramMessage,
}));

import { GET } from './route';

const request = (authorization?: string) =>
  new NextRequest('http://localhost:3000/api/cron/daily-events', {
    headers: authorization ? { Authorization: authorization } : {},
  });

const authed = () => request('Bearer test-cron-secret');

beforeEach(() => {
  // Check-ins are sent only from production; most tests cover that path.
  vi.stubEnv('VERCEL_ENV', 'production');
  mocks.claims.clear();
  mocks.sendTelegramMessage.mockReset();
  mocks.withMonitor.mockReset();
  mocks.withMonitor.mockImplementation(
    async (_slug: string, fn: () => Promise<unknown>) => fn(),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  mocks.calculateAndSaveDailyRecommendation.mockResolvedValue({
    success: true,
    type: 'movie',
    created: true,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('GET /api/cron/daily-events', () => {
  it('runs the job without a check-in outside production', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    mocks.getTomorrowEvents.mockResolvedValue([]);
    const response = await GET(authed());
    expect(response.status).toBe(200);
    expect(mocks.withMonitor).not.toHaveBeenCalled();
    expect(mocks.calculateAndSaveDailyRecommendation).toHaveBeenCalled();
  });

  it('returns 401 without the cron secret and does no work', async () => {
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(mocks.getTomorrowEvents).not.toHaveBeenCalled();
    expect(mocks.calculateAndSaveDailyRecommendation).not.toHaveBeenCalled();
    expect(mocks.withMonitor).not.toHaveBeenCalled();
  });

  it('runs the job inside the daily-events monitor when authorized', async () => {
    mocks.getTomorrowEvents.mockResolvedValue([]);
    await GET(authed());
    expect(mocks.withMonitor).toHaveBeenCalledTimes(1);
    expect(mocks.withMonitor.mock.calls[0][0]).toBe('daily-events');
    expect(mocks.withMonitor.mock.calls[0][2]).toMatchObject({
      schedule: { type: 'crontab', value: '0,20 22 * * *' },
      timezone: 'America/Argentina/Buenos_Aires',
    });
  });

  it('marks the check-in failed but still returns the 500 response', async () => {
    mocks.getTomorrowEvents.mockResolvedValue([]);
    mocks.calculateAndSaveDailyRecommendation.mockResolvedValue({
      success: false,
      error: 'boom',
    });
    let monitorThrew = false;
    mocks.withMonitor.mockImplementation(
      async (_slug: string, fn: () => Promise<unknown>) => {
        try {
          return await fn();
        } catch (error) {
          monitorThrew = true;
          throw error;
        }
      },
    );
    const response = await GET(authed());
    expect(monitorThrew).toBe(true);
    expect(response.status).toBe(500);
  });

  it('skips Telegram when there are no events tomorrow but still computes the recommendation', async () => {
    mocks.getTomorrowEvents.mockResolvedValue([]);
    const response = await GET(authed());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.sendTelegramMessage).not.toHaveBeenCalled();
    expect(body.events).toMatchObject({ success: true, skipped: true, eventsCount: 0 });
    expect(body.recommendation).toMatchObject({
      success: true,
      today: { success: true, type: 'movie' },
      tomorrow: { success: true, type: 'movie' },
    });
  });

  it('ensures a row for Argentina today and tomorrow, not UTC dates', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 23:50 in Argentina on 31 Dec is already 02:50 UTC on 1 Jan.
    vi.setSystemTime(new Date('2027-01-01T02:50:00Z'));
    try {
      mocks.getTomorrowEvents.mockResolvedValue([]);
      await GET(authed());
    } finally {
      vi.useRealTimers();
    }

    expect(mocks.calculateAndSaveDailyRecommendation.mock.calls.map((c) => c[0])).toEqual([
      '2026-12-31',
      '2027-01-01',
    ]);
  });

  it('invalidates the daily-recommendation cache only when a row was created', async () => {
    mocks.getTomorrowEvents.mockResolvedValue([]);
    await GET(authed());
    expect(revalidateTag).toHaveBeenCalledWith('daily-recommendation', { expire: 0 });

    vi.mocked(revalidateTag).mockClear();
    mocks.calculateAndSaveDailyRecommendation.mockResolvedValue({
      success: true,
      type: 'movie',
      created: false,
    });
    await GET(authed());
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('sends one Telegram message listing tomorrow\'s events', async () => {
    mocks.getTomorrowEvents.mockResolvedValue([
      { title: 'Cine', description: 'Ronin', type: 'OTHER', time: null },
    ]);
    const response = await GET(authed());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.sendTelegramMessage).toHaveBeenCalledOnce();
    expect(mocks.sendTelegramMessage.mock.calls[0][0]).toContain('Eventos de mañana');
    expect(mocks.sendTelegramMessage.mock.calls[0][0]).toContain('Cine');
    expect(body.events).toMatchObject({ success: true, eventsCount: 1, skipped: false });
  });

  it('reports 500 with the error when Telegram fails, yet still runs the recommendation', async () => {
    mocks.getTomorrowEvents.mockResolvedValue([
      { title: 'Cine', description: '', type: 'OTHER', time: null },
    ]);
    mocks.sendTelegramMessage.mockRejectedValue(new Error('Telegram API error: 500'));
    const response = await GET(authed());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.events.error).toBe('No se pudo enviar a Telegram: Telegram API error: 500');
    expect(mocks.calculateAndSaveDailyRecommendation).toHaveBeenCalledTimes(2);
    expect(body.recommendation.success).toBe(true);
  });

  const oneEvent = [{ title: 'Cine', description: '', type: 'OTHER', time: null }];

  /** Fakes only `Date`, at the given UTC instant. */
  function at(utcIso: string) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(utcIso));
  }

  it('sends nothing on a second call for the same date and still returns 200', async () => {
    mocks.getTomorrowEvents.mockResolvedValue(oneEvent);
    at('2026-03-05T01:00:00Z'); // 22:00 on 4 March in Argentina
    await GET(authed());
    at('2026-03-05T01:20:00Z'); // the 22:20 retry
    const response = await GET(authed());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.sendTelegramMessage).toHaveBeenCalledOnce();
    expect(body.events).toMatchObject({ success: true, alreadySent: true, eventsCount: 1 });
  });

  it('releases the claim when the send fails, so the next call sends', async () => {
    mocks.getTomorrowEvents.mockResolvedValue(oneEvent);
    mocks.sendTelegramMessage.mockRejectedValueOnce(new Error('Telegram API error: 500'));
    at('2026-03-05T01:00:00Z');

    const failed = await GET(authed());
    expect(failed.status).toBe(500);
    expect([...mocks.claims]).toEqual([]);

    const retried = await GET(authed());
    const body = await retried.json();
    expect(retried.status).toBe(200);
    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(2);
    expect(body.events).toMatchObject({ success: true, alreadySent: false });
    expect([...mocks.claims]).toEqual(['events:2026-03-05']);
  });

  it.each([
    // 22:00 in Argentina is already the next day in UTC.
    ['2026-03-05T01:00:00Z', '2026-03-05', 'jueves, 5 de marzo de 2026'],
    ['2026-12-31T01:00:00Z', '2026-12-31', 'jueves, 31 de diciembre de 2026'],
    ['2027-01-01T01:00:00Z', '2027-01-01', 'viernes, 1 de enero de 2027'],
  ])('keys and titles by the Argentina date of the event (%s)', async (now, date, title) => {
    mocks.getTomorrowEvents.mockResolvedValue(oneEvent);
    at(now);
    await GET(authed());

    expect([...mocks.claims]).toEqual([`events:${date}`]);
    expect(mocks.getTomorrowEvents).toHaveBeenCalledWith(date);
    expect(mocks.sendTelegramMessage.mock.calls[0][0]).toContain(title);
    expect(mocks.sendTelegramMessage.mock.calls[0][1]).toEqual({ chatId: 'test-chat-id' });
  });

  it('reports 500 when the recommendation fails', async () => {
    mocks.getTomorrowEvents.mockResolvedValue([]);
    mocks.calculateAndSaveDailyRecommendation.mockResolvedValue({
      success: false,
      error: 'no movies',
    });
    const response = await GET(authed());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.recommendation).toMatchObject({
      success: false,
      today: { success: false, error: 'no movies' },
    });
  });
});
