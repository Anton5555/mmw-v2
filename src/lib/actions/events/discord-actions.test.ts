import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  event: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
  env: {} as Record<string, string | undefined>,
  fetch: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/env', () => ({ env: mocks.env }));
vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/db', () => ({ prisma: { event: mocks.event } }));
vi.mock('@sentry/nextjs', () => ({
  captureException: mocks.captureException,
  withScope: (fn: (scope: { setTag: () => void }) => void) => fn({ setTag: () => {} }),
}));
// Nothing in this file may reach the network.
vi.stubGlobal('fetch', mocks.fetch);

import { createEventAction } from './create-event';
import { deleteEventAction } from './delete-event';
import { retryDiscordSyncAction } from './retry-discord-sync';
import { updateEventAction } from './update-event';

const SYNC_WARNING = 'El evento se guardó, pero no se pudo actualizar Discord';
const DELETE_WARNING = 'El evento se eliminó, pero sigue en Discord. Borralo a mano.';
const TIME_ERROR = 'Elegí una hora futura para crearlo en Discord';

const future = new Date(Date.now() + 7 * 86_400_000);
future.setUTCHours(23, 0, 0, 0);
const past = new Date('2020-03-05T23:00:00Z');

const input = {
  title: 'Cine',
  description: 'Ronin',
  month: 3,
  day: 5,
  year: 2026,
  type: 'DISCORD' as const,
  time: future,
  discordSync: true,
};

const stored = {
  id: 'e1',
  title: 'Cine',
  description: 'Ronin',
  month: 3,
  day: 5,
  year: 2026,
  type: 'DISCORD',
  time: future,
  createdBy: 'me',
  discordSync: true,
  discordEventId: 'd1' as string | null,
  discordSyncFailed: false,
};

const reply = (status: number, body: unknown = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

const methods = () => mocks.fetch.mock.calls.map(([, init]) => (init as RequestInit).method);

/** The row the action left behind: create/update data merged in call order. */
let row: Record<string, unknown>;

beforeEach(() => {
  Object.assign(mocks.env, {
    DISCORD_BOT_TOKEN: 'secret-token',
    DISCORD_GUILD_ID: 'guild',
    DISCORD_VOICE_CHANNEL_ID: 'voice',
  });
  mocks.getSession.mockResolvedValue({ user: { id: 'me' } });
  row = { ...stored };
  mocks.event.findMany.mockResolvedValue([]);
  mocks.event.findUnique.mockImplementation(async () => ({ ...row }));
  mocks.event.create.mockImplementation(async ({ data }) => {
    row = { discordEventId: null, discordSyncFailed: false, ...data };
    return { ...row };
  });
  mocks.event.update.mockImplementation(async ({ data }) => {
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) row[key] = value;
    }
    return { ...row };
  });
  mocks.fetch.mockImplementation(async (_url, init: RequestInit) =>
    init.method === 'DELETE' ? reply(204) : reply(200, { id: 'd2' })
  );
});

const actions = [
  ['updateEventAction', () => updateEventAction('e1', input)],
  ['deleteEventAction', () => deleteEventAction('e1')],
  ['retryDiscordSyncAction', () => retryDiscordSyncAction('e1')],
] as const;

describe.each(actions)('%s guards', (_name, run) => {
  it('does nothing in Discord for signed-out callers', async () => {
    mocks.getSession.mockResolvedValue(null);
    row.discordSyncFailed = true;
    await expect(run()).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.event.update).not.toHaveBeenCalled();
    expect(mocks.event.delete).not.toHaveBeenCalled();
  });

  it('only lets the creator act', async () => {
    row.createdBy = 'someone-else';
    row.discordSyncFailed = true;
    await expect(run()).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.event.update).not.toHaveBeenCalled();
    expect(mocks.event.delete).not.toHaveBeenCalled();
  });
});

it('createEventAction does nothing in Discord for signed-out callers', async () => {
  mocks.getSession.mockResolvedValue(null);
  await createEventAction(input);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.event.create).not.toHaveBeenCalled();
});

describe('a Discord failure never blocks the calendar', () => {
  beforeEach(() => {
    mocks.fetch.mockResolvedValue(reply(500));
  });

  it('keeps the created event and warns', async () => {
    const result = await createEventAction(input);
    expect(result).toMatchObject({ ok: true, discordWarning: SYNC_WARNING });
    expect(mocks.event.create).toHaveBeenCalledOnce();
    expect(mocks.event.delete).not.toHaveBeenCalled();
    expect(row).toMatchObject({ discordSync: true, discordEventId: null, discordSyncFailed: true });
    expect(mocks.captureException).toHaveBeenCalled();
  });

  it('keeps the edit and warns', async () => {
    const result = await updateEventAction('e1', { ...input, title: 'Nuevo' });
    expect(result).toMatchObject({ ok: true, discordWarning: SYNC_WARNING });
    expect(row).toMatchObject({ title: 'Nuevo', discordEventId: 'd1', discordSyncFailed: true });
  });

  it('deletes the event anyway and asks to delete it by hand', async () => {
    const result = await deleteEventAction('e1');
    expect(result).toEqual({ ok: true, discordWarning: DELETE_WARNING });
    expect(mocks.event.delete).toHaveBeenCalledWith({ where: { id: 'e1' } });
  });

  it('survives a network error without leaking the token', async () => {
    mocks.fetch.mockRejectedValue(new TypeError('Bot secret-token is an invalid header value'));
    await expect(createEventAction(input)).resolves.toMatchObject({ ok: true, discordWarning: SYNC_WARNING });
    const [error] = mocks.captureException.mock.calls[0];
    expect(String((error as Error).stack)).not.toContain('secret-token');
    expect((error as Error).cause).toBeUndefined();
  });

  it('keeps the id when turning the control off fails, and a retry finishes the deletion', async () => {
    await updateEventAction('e1', { ...input, discordSync: false });
    expect(row).toMatchObject({ discordSync: false, discordEventId: 'd1', discordSyncFailed: true });

    mocks.fetch.mockReset();
    mocks.fetch.mockResolvedValue(reply(204));
    await expect(retryDiscordSyncAction('e1')).resolves.toEqual({ ok: true });
    expect(methods()).toEqual(['DELETE']);
    expect(row).toMatchObject({ discordEventId: null, discordSyncFailed: false });
  });
});

describe('no Discord call', () => {
  const cases = [
    ['the control is off', { discordSync: false }],
    ['the event has another type', { type: 'OTHER' as const }],
  ] as const;

  it.each(cases)('when %s', async (_name, change) => {
    row.discordEventId = null;
    row.discordSync = false;
    await createEventAction({ ...input, ...change });
    row = { ...stored, discordSync: false, discordEventId: null };
    await updateEventAction('e1', { ...input, ...change });
    row = { ...stored, discordSync: false, discordEventId: null };
    await deleteEventAction('e1');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each(['DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID', 'DISCORD_VOICE_CHANNEL_ID'])(
    'when %s is missing, even with a past time',
    async (name) => {
      mocks.env[name] = undefined;
      await expect(createEventAction({ ...input, time: past })).resolves.toMatchObject({ ok: true });
      expect(row).toMatchObject({ discordSync: false });
      row = { ...stored };
      await expect(updateEventAction('e1', input)).resolves.toMatchObject({ ok: true });
      // The member's stored choice is not overwritten.
      expect(row).toMatchObject({ discordSync: true, discordEventId: 'd1' });
      await expect(retryDiscordSyncAction('e1')).resolves.toEqual({ ok: true });
      await expect(deleteEventAction('e1')).resolves.toEqual({ ok: true });
      expect(mocks.fetch).not.toHaveBeenCalled();
    }
  );
});

describe('start time with the control on', () => {
  const bad = [
    ['no time', undefined],
    ['00:00 Argentina time', new Date('2099-03-05T03:00:00Z')],
    ['a past time', past],
  ] as const;

  it.each(bad)('refuses %s on the server', async (_name, time) => {
    await expect(createEventAction({ ...input, time })).resolves.toEqual({ ok: false, error: TIME_ERROR });
    row.discordEventId = null;
    await expect(updateEventAction('e1', { ...input, time })).resolves.toEqual({ ok: false, error: TIME_ERROR });
    expect(mocks.event.create).not.toHaveBeenCalled();
    expect(mocks.event.update).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each(bad)('accepts %s with the control off', async (_name, time) => {
    await expect(createEventAction({ ...input, time, discordSync: false })).resolves.toMatchObject({ ok: true });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('lets the creator fix the title of a synced event that already started, without calling Discord', async () => {
    row.time = past;
    await expect(updateEventAction('e1', { ...input, title: 'Cine (fix)', time: past })).resolves.toMatchObject({
      ok: true,
    });
    expect(row).toMatchObject({ title: 'Cine (fix)', discordEventId: 'd1' });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe('the outcome cannot be stored', () => {
  const failOutcomeWrite = () => {
    const apply = mocks.event.update.getMockImplementation()!;
    mocks.event.update.mockImplementation(async (args) => {
      // The outcome write is the only one without a title.
      if (!('title' in args.data)) throw new Error('db down');
      return apply(args);
    });
  };

  it('leaves a created event pending, so it can be retried', async () => {
    failOutcomeWrite();
    await expect(createEventAction(input)).resolves.toMatchObject({ discordWarning: SYNC_WARNING });
    expect(row).toMatchObject({ discordSync: true, discordEventId: null, discordSyncFailed: true });
  });

  it.each([
    ['sync is newly turned on', { discordSync: false, discordEventId: null }],
    ['a started event moves to the future', { time: past }],
  ])('leaves an edit pending when %s', async (_name, before) => {
    Object.assign(row, before);
    failOutcomeWrite();
    await expect(updateEventAction('e1', input)).resolves.toMatchObject({ discordWarning: SYNC_WARNING });
    expect(row).toMatchObject({ discordEventId: null, discordSyncFailed: true });
  });

  it('clears the pending mark when the create succeeds, without a lookup', async () => {
    Object.assign(row, { discordSync: false, discordEventId: null });
    await updateEventAction('e1', input);
    expect(methods()).toEqual(['POST']);
    expect(row).toMatchObject({ discordEventId: 'd2', discordSyncFailed: false });
  });

  it('does not mark an event pending without Discord configured', async () => {
    mocks.env.DISCORD_BOT_TOKEN = undefined;
    await createEventAction(input);
    expect(row).toMatchObject({ discordSyncFailed: false });
  });
});

describe('a successful sync', () => {
  it('creates the Discord event and stores its id', async () => {
    const result = await createEventAction(input);
    expect(result).toMatchObject({ ok: true, event: { discordEventId: 'd2' } });
    expect(result).not.toHaveProperty('discordWarning');
    expect(methods()).toEqual(['POST']);
    expect(row).toMatchObject({ discordEventId: 'd2', discordSyncFailed: false });
  });

  it('keeps the stored choice when an edit omits it', async () => {
    const withoutChoice = { ...input, discordSync: undefined };
    await updateEventAction('e1', withoutChoice);
    expect(methods()).toEqual(['PATCH']);
    expect(row).toMatchObject({ discordSync: true });
  });

  it('retry refuses to create an event whose start time has passed', async () => {
    Object.assign(row, { time: past, discordEventId: null, discordSyncFailed: true });
    await expect(retryDiscordSyncAction('e1')).resolves.toEqual({ ok: false, error: TIME_ERROR });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('retry does nothing when nothing is pending', async () => {
    await expect(retryDiscordSyncAction('e1')).resolves.toEqual({ ok: true });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
