import { updateTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  event: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/db', () => ({ prisma: { event: mocks.event } }));

import { deleteEventAction } from './delete-event';
import { updateEventAction } from './update-event';

const input = {
  title: 'Renamed',
  description: 'Updated',
  month: 4,
  day: 9,
  type: 'OTHER' as const,
  year: 2026,
  time: undefined,
};

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'me' } });
});

describe.each([
  ['updateEventAction', () => updateEventAction('e1', input)],
  ['deleteEventAction', () => deleteEventAction('e1')],
] as const)('%s guards', (_name, run) => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(run()).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.event.findUnique).not.toHaveBeenCalled();
  });

  it('404s for unknown events', async () => {
    mocks.event.findUnique.mockResolvedValue(null);
    await expect(run()).resolves.toEqual({ ok: false, error: 'Evento no encontrado' });
  });

  it("only lets the creator touch an event", async () => {
    mocks.event.findUnique.mockResolvedValue({ createdBy: 'someone-else' });
    await expect(run()).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.event.update).not.toHaveBeenCalled();
    expect(mocks.event.delete).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });
});

describe('invalid input', () => {
  const invalid = { ok: false, error: 'Los datos enviados no son válidos' };

  it('updateEventAction rejects bad ids and bad data without touching Prisma', async () => {
    await expect(updateEventAction('', input)).resolves.toEqual(invalid);
    await expect(updateEventAction('e1', { ...input, month: 13 })).resolves.toEqual(invalid);
    await expect(updateEventAction('e1', { ...input, title: '' })).resolves.toEqual(invalid);
    expect(mocks.event.findUnique).not.toHaveBeenCalled();
    expect(mocks.event.update).not.toHaveBeenCalled();
  });

  it('deleteEventAction rejects empty and non-string ids without touching Prisma', async () => {
    await expect(deleteEventAction('')).resolves.toEqual(invalid);
    await expect(deleteEventAction({ $ne: 'x' } as unknown as string)).resolves.toEqual(invalid);
    expect(mocks.event.findUnique).not.toHaveBeenCalled();
    expect(mocks.event.delete).not.toHaveBeenCalled();
  });
});

describe('updateEventAction', () => {
  it('updates the event fields (never the creator) and invalidates the events cache', async () => {
    mocks.event.findUnique.mockResolvedValue({ createdBy: 'me' });
    mocks.event.update.mockImplementation(async ({ data }) => ({ id: 'e1', ...data }));

    const result = await updateEventAction('e1', input);

    const call = mocks.event.update.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'e1' });
    expect(call.data).toEqual({
      title: 'Renamed',
      description: 'Updated',
      month: 4,
      day: 9,
      year: 2026,
      time: null,
      type: 'OTHER',
      discordSync: false,
    });
    expect(call.data).not.toHaveProperty('createdBy');
    expect(result).toMatchObject({ ok: true, event: { id: 'e1', title: 'Renamed' } });
    expect(updateTag).toHaveBeenCalledWith('events');
  });
});

describe('updateEventAction shapes', () => {
  beforeEach(() => {
    mocks.event.findUnique.mockResolvedValue({ createdBy: 'me' });
    mocks.event.update.mockImplementation(async ({ data }) => ({ id: 'e1', ...data }));
  });

  it('keeps the time Date for a DISCORD event', async () => {
    const time = new Date('2026-03-05T20:00:00Z');
    await updateEventAction('e1', { ...input, type: 'DISCORD', year: 2026, time });
    const { data } = mocks.event.update.mock.calls[0][0];
    expect(data).toMatchObject({ type: 'DISCORD', year: 2026 });
    expect(data.time).toBeInstanceOf(Date);
    expect(data.time.getTime()).toBe(time.getTime());
  });
});

describe('updateEventAction to a date-only type', () => {
  it('clears the stored year and time', async () => {
    mocks.event.findUnique.mockResolvedValue({ createdBy: 'me' });
    mocks.event.update.mockImplementation(async ({ data }) => ({ id: 'e1', ...data }));

    await updateEventAction('e1', {
      title: 'Cumple',
      month: 4,
      day: 9,
      type: 'BIRTHDAY',
    });

    const { data } = mocks.event.update.mock.calls[0][0];
    expect(data.year).toBeNull();
    expect(data.time).toBeNull();
  });
});

describe('deleteEventAction', () => {
  it('deletes the event and invalidates the events cache', async () => {
    mocks.event.findUnique.mockResolvedValue({ createdBy: 'me' });

    await expect(deleteEventAction('e1')).resolves.toEqual({ ok: true });

    expect(mocks.event.delete).toHaveBeenCalledWith({ where: { id: 'e1' } });
    expect(updateTag).toHaveBeenCalledWith('events');
  });
});
