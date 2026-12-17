import { updateTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  eventCreate: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('@/lib/db', () => ({ prisma: { event: { create: mocks.eventCreate } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));

import { createEventAction } from './create-event';

const input = {
  title: 'Cine',
  description: 'Ronin',
  month: 3,
  day: 5,
  type: 'OTHER' as const,
  year: 2026,
  time: undefined,
};

beforeEach(() => {
  mocks.eventCreate.mockImplementation(async ({ data }) => data);
});

describe('createEventAction', () => {
  it('rejects unauthenticated callers without touching the database', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(createEventAction(input)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.eventCreate).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('keeps the time Date for a DISCORD event', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    const time = new Date('2026-03-05T20:00:00Z');
    await createEventAction({ ...input, type: 'DISCORD', year: 2026, time });
    const { data } = mocks.eventCreate.mock.calls[0][0];
    expect(data).toMatchObject({ type: 'DISCORD', year: 2026 });
    expect(data.time).toBeInstanceOf(Date);
    expect(data.time.getTime()).toBe(time.getTime());
  });

  it('creates a BIRTHDAY without year or time', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    await createEventAction({ title: 'Cumple', month: 3, day: 5, type: 'BIRTHDAY' });
    const { data } = mocks.eventCreate.mock.calls[0][0];
    expect(data.type).toBe('BIRTHDAY');
    expect(data.year).toBeUndefined();
    expect(data.time).toBeUndefined();
  });

  it('rejects invalid input without touching the database', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    await expect(createEventAction({ ...input, title: '' })).resolves.toEqual({
      ok: false,
      error: 'Los datos enviados no son válidos',
    });
    await expect(createEventAction({ ...input, month: 13 })).resolves.toEqual({
      ok: false,
      error: 'Los datos enviados no son válidos',
    });
    expect(mocks.eventCreate).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('creates the event attributed to the session user and revalidates the events cache', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    const result = await createEventAction(input);

    expect(mocks.eventCreate).toHaveBeenCalledOnce();
    const { data } = mocks.eventCreate.mock.calls[0][0];
    expect(data).toMatchObject({ title: 'Cine', createdBy: 'user-1', month: 3, day: 5 });
    expect(data.id).toEqual(expect.any(String));
    expect(result).toEqual({ ok: true, event: data });
    expect(updateTag).toHaveBeenCalledWith('events');
  });
});
