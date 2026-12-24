import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  captureException: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ prisma: { event: { findMany: mocks.findMany } } }));

vi.mock('@/env', () => ({
  env: {
    DISCORD_BOT_TOKEN: 'secret-token',
    DISCORD_GUILD_ID: 'guild',
    DISCORD_VOICE_CHANNEL_ID: 'voice',
  },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: mocks.captureException,
  withScope: (fn: (scope: { setTag: () => void }) => void) => fn({ setTag: () => {} }),
}));
vi.stubGlobal('fetch', mocks.fetch);

import { syncDiscordEvent, type SyncState } from './sync-event';

const future = new Date(Date.now() + 7 * 86_400_000);
future.setUTCHours(23, 0, 0, 0);
const later = new Date(future.getTime() + 86_400_000);
const past = new Date('2020-03-05T23:00:00Z');

const synced: SyncState = {
  title: 'Cine',
  description: 'Ronin',
  type: 'DISCORD',
  time: future,
  discordSync: true,
  discordEventId: 'd1',
  discordSyncFailed: false,
};
const unsynced: SyncState = { ...synced, discordEventId: null };

const reply = (status: number, body: unknown = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

const calls = () =>
  mocks.fetch.mock.calls.map(([url, init]) => {
    const path = String(url).replace('https://discord.com/api/v10', '');
    return `${(init as RequestInit).method} ${path}`;
  });

beforeEach(() => {
  mocks.findMany.mockReset();
  mocks.findMany.mockResolvedValue([]);
  mocks.fetch.mockReset();
  mocks.fetch.mockImplementation(async (_url, init: RequestInit) =>
    init.method === 'DELETE' ? reply(204) : reply(200, { id: 'new' })
  );
});

describe('syncDiscordEvent', () => {
  it('creates a new Discord event when the old one was cancelled or ended there', async () => {
    mocks.fetch.mockImplementation(async (_url, init: RequestInit) =>
      init.method === 'PATCH'
        ? reply(403, { code: 180000, message: 'Cannot update a finished event' })
        : reply(200, { id: 'new' })
    );
    await expect(syncDiscordEvent(synced, { ...synced, title: 'Otro' })).resolves.toEqual({
      ok: true,
      discordEventId: 'new',
      discordSyncFailed: false,
    });
    expect(calls()).toEqual([
      'PATCH /guilds/guild/scheduled-events/d1',
      'POST /guilds/guild/scheduled-events',
    ]);
  });

  it('modifies the Discord event on an edit', async () => {
    await expect(syncDiscordEvent(synced, { ...synced, title: 'Otro' })).resolves.toEqual({
      ok: true,
      discordEventId: 'd1',
      discordSyncFailed: false,
    });
    expect(calls()).toEqual(['PATCH /guilds/guild/scheduled-events/d1']);
  });

  it.each([
    ['the control is turned off', { discordSync: false }],
    ['the type changes', { type: 'OTHER' as const }],
  ])('deletes it when %s', async (_name, change) => {
    await expect(syncDiscordEvent(synced, { ...synced, ...change })).resolves.toEqual({
      ok: true,
      discordEventId: null,
      discordSyncFailed: false,
    });
    expect(calls()).toEqual(['DELETE /guilds/guild/scheduled-events/d1']);
  });

  it('creates it again when modify returns 404', async () => {
    mocks.fetch.mockResolvedValueOnce(reply(404));
    await expect(syncDiscordEvent(synced, synced)).resolves.toMatchObject({ ok: true, discordEventId: 'new' });
    expect(calls()).toEqual([
      'PATCH /guilds/guild/scheduled-events/d1',
      'POST /guilds/guild/scheduled-events',
    ]);
  });

  it('counts a 404 on delete as done', async () => {
    mocks.fetch.mockResolvedValue(reply(404));
    await expect(syncDiscordEvent(synced, null)).resolves.toEqual({
      ok: true,
      discordEventId: null,
      discordSyncFailed: false,
    });
  });

  it('counts a 429 as a failure', async () => {
    mocks.fetch.mockResolvedValue(reply(429, { retry_after: 3 }));
    await expect(syncDiscordEvent(synced, synced)).resolves.toEqual({
      ok: false,
      discordEventId: 'd1',
      discordSyncFailed: true,
    });
    expect(mocks.captureException).toHaveBeenCalled();
  });

  it('leaves an event that already started alone', async () => {
    const started = { ...synced, time: past };
    await expect(syncDiscordEvent(started, { ...started, title: 'Otro' })).resolves.toEqual({
      ok: true,
      discordEventId: 'd1',
      discordSyncFailed: false,
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('creates a new event when a started one moves to the future', async () => {
    await expect(syncDiscordEvent({ ...synced, time: past }, synced)).resolves.toMatchObject({
      discordEventId: 'new',
    });
    expect(calls()).toEqual(['POST /guilds/guild/scheduled-events']);
  });

  it('forgets the started event when creating the new one fails', async () => {
    mocks.fetch.mockResolvedValue(reply(500));
    await expect(syncDiscordEvent({ ...synced, time: past }, synced)).resolves.toEqual({
      ok: false,
      discordEventId: null,
      discordSyncFailed: true,
    });
  });

  describe('retrying a create', () => {
    const failed = { ...unsynced, discordSyncFailed: true };
    const match = {
      id: 'found',
      name: 'Cine',
      channel_id: 'voice',
      scheduled_start_time: future.toISOString().replace('Z', '+00:00'),
      creator_id: 'bot',
    };
    const serve = (events: unknown[]) =>
      mocks.fetch.mockImplementation(async (url, init: RequestInit) => {
        if (String(url).endsWith('/users/@me')) return reply(200, { id: 'bot' });
        if (init.method === 'GET') return reply(200, events);
        return reply(200, { id: init.method === 'PATCH' ? 'found' : 'new' });
      });

    it('reuses the event a timed-out create left behind', async () => {
      serve([match]);
      await expect(syncDiscordEvent(failed, failed)).resolves.toEqual({
        ok: true,
        discordEventId: 'found',
        discordSyncFailed: false,
      });
      expect(calls().some((call) => call.startsWith('POST'))).toBe(false);
      expect(calls()).toContain('PATCH /guilds/guild/scheduled-events/found');
    });

    it.each([
      ['another author', { creator_id: 'someone' }],
      ['another title', { name: 'Otro' }],
      ['another channel', { channel_id: 'other' }],
      ['another start', { scheduled_start_time: later.toISOString() }],
    ])('creates when the only candidate has %s', async (_name, change) => {
      serve([{ ...match, ...change }]);
      await expect(syncDiscordEvent(failed, failed)).resolves.toMatchObject({ discordEventId: 'new' });
    });

    it('skips a matching Discord event that belongs to another calendar row', async () => {
      serve([{ ...match, id: 'theirs' }, match]);
      mocks.findMany.mockResolvedValue([{ discordEventId: 'theirs' }]);

      await expect(syncDiscordEvent(failed, failed)).resolves.toMatchObject({ discordEventId: 'found' });

      expect(mocks.findMany).toHaveBeenCalledWith({
        where: { discordEventId: { in: ['theirs', 'found'] } },
        select: { discordEventId: true },
      });
      expect(calls()).not.toContain('PATCH /guilds/guild/scheduled-events/theirs');
    });

    it.each([
      ['the control is turned off', { ...failed, discordSync: false }],
      ['the type changes', { ...failed, type: 'OTHER' as const }],
      ['the app event is deleted', null],
    ])('deletes the leftover event when %s', async (_name, after) => {
      serve([match]);
      await expect(syncDiscordEvent(failed, after)).resolves.toEqual({
        ok: true,
        discordEventId: null,
        discordSyncFailed: false,
      });
      expect(calls()).toContain('DELETE /guilds/guild/scheduled-events/found');
    });

    it('deletes the leftover on a retry after the control was turned off', async () => {
      serve([match]);
      const off = { ...failed, discordSync: false };
      await syncDiscordEvent(off, off);
      expect(calls()).toContain('DELETE /guilds/guild/scheduled-events/found');
    });

    it("never deletes another row's event", async () => {
      serve([match]);
      mocks.findMany.mockResolvedValue([{ discordEventId: 'found' }]);
      await expect(syncDiscordEvent(failed, null)).resolves.toMatchObject({ ok: true });
      expect(calls().some((call) => call.startsWith('DELETE'))).toBe(false);
    });

    it('looks for the leftover when the control is turned back on', async () => {
      mocks.fetch.mockImplementation(async (url: string, init: RequestInit) => {
        if (init.method !== 'GET') return reply(200, { id: 'new' });
        if (String(url).endsWith('/users/@me')) return reply(200, { id: 'bot' });
        return reply(200, [
          {
            id: 'left',
            name: 'Cine',
            channel_id: 'voice',
            scheduled_start_time: future.toISOString(),
            creator_id: 'bot',
          },
        ]);
      });
      const before = { ...unsynced, discordSync: false, discordSyncFailed: true };
      const outcome = await syncDiscordEvent(before, { ...before, discordSync: true });

      expect(outcome).toEqual({ ok: true, discordEventId: 'left', discordSyncFailed: false });
      expect(calls().some((call) => call.startsWith('POST'))).toBe(false);
    });

    it('stays pending when the leftover lookup fails', async () => {
      mocks.fetch.mockResolvedValue(reply(500));
      await expect(syncDiscordEvent(failed, null)).resolves.toEqual({
        ok: false,
        discordEventId: null,
        discordSyncFailed: true,
      });
    });

    it('makes no call for a never-synced event that is turned off or deleted', async () => {
      await syncDiscordEvent(unsynced, { ...unsynced, discordSync: false });
      await syncDiscordEvent(unsynced, null);
      expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('does not look for one on a first create', async () => {
      await syncDiscordEvent(null, unsynced);
      expect(calls()).toEqual(['POST /guilds/guild/scheduled-events']);
    });
  });
});
