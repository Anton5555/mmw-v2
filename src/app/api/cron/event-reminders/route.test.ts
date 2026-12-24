import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getEventsToRemind: vi.fn(),
  sendTelegramMessage: vi.fn(),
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

vi.mock('@/lib/api/telegram-events', () => ({ getEventsToRemind: mocks.getEventsToRemind }));
vi.mock('@/lib/utils/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/telegram')>()),
  sendTelegramMessage: mocks.sendTelegramMessage,
}));

import { GET } from './route';

const request = (authorization?: string) =>
  new NextRequest('http://localhost:3000/api/cron/event-reminders', {
    headers: authorization ? { Authorization: authorization } : {},
  });

const authed = () => request('Bearer test-cron-secret');

const event = (id: string, time = '2026-03-06T00:00:00Z') => ({
  id,
  title: `Evento ${id}`,
  description: 'Ronin',
  type: 'DISCORD',
  time: new Date(time),
});

const now = new Date('2026-03-05T23:05:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  mocks.claims.clear();
  mocks.getEventsToRemind.mockReset();
  mocks.sendTelegramMessage.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/cron/event-reminders', () => {
  it.each([undefined, 'Bearer wrong'])(
    'returns 401 without the cron secret and does no work (%s)',
    async (authorization) => {
      const response = await GET(request(authorization));
      expect(response.status).toBe(401);
      expect(mocks.getEventsToRemind).not.toHaveBeenCalled();
      expect(mocks.sendTelegramMessage).not.toHaveBeenCalled();
      expect(mocks.claims.size).toBe(0);
    }
  );

  it('sends one message per event to the club chat and answers with counts only', async () => {
    mocks.getEventsToRemind.mockResolvedValue([event('a'), event('b')]);
    const response = await GET(authed());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      found: 2,
      sent: 2,
      alreadySent: 0,
      failed: 0,
    });
    expect(mocks.getEventsToRemind).toHaveBeenCalledWith(now);
    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(2);
    expect(mocks.sendTelegramMessage.mock.calls[0][0]).toContain('Hoy a las 21:00');
    expect(mocks.sendTelegramMessage.mock.calls[0][1]).toEqual({ chatId: 'test-chat-id' });
    expect([...mocks.claims]).toEqual([
      'event-reminder:a:2026-03-06T00:00:00.000Z',
      'event-reminder:b:2026-03-06T00:00:00.000Z',
    ]);
  });

  it('sends nothing on a second call', async () => {
    mocks.getEventsToRemind.mockResolvedValue([event('a')]);
    await GET(authed());
    const response = await GET(authed());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ found: 1, sent: 0, alreadySent: 1 });
    expect(mocks.sendTelegramMessage).toHaveBeenCalledOnce();
  });

  it('sends again when the event time changes', async () => {
    mocks.getEventsToRemind.mockResolvedValue([event('a')]);
    await GET(authed());
    mocks.getEventsToRemind.mockResolvedValue([event('a', '2026-03-05T23:45:00Z')]);
    const response = await GET(authed());

    expect(await response.json()).toMatchObject({ sent: 1, alreadySent: 0 });
    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an error from Telegram', new Error('Telegram API error: 500')],
    ['an aborted send', new DOMException('The operation timed out', 'TimeoutError')],
  ])('returns 500 on %s, sends the others and retries only that one', async (_label, error) => {
    mocks.getEventsToRemind.mockResolvedValue([event('a'), event('b'), event('c')]);
    mocks.sendTelegramMessage.mockImplementation(async (message: string) => {
      if (message.includes('Evento b')) throw error;
    });

    const failed = await GET(authed());
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({
      success: false,
      found: 3,
      sent: 2,
      alreadySent: 0,
      failed: 1,
    });
    expect(mocks.claims.size).toBe(2);

    mocks.sendTelegramMessage.mockReset();
    const retried = await GET(authed());

    expect(retried.status).toBe(200);
    expect(await retried.json()).toMatchObject({ sent: 1, alreadySent: 2, failed: 0 });
    expect(mocks.sendTelegramMessage).toHaveBeenCalledOnce();
    expect(mocks.sendTelegramMessage.mock.calls[0][0]).toContain('Evento b');
  });
});
