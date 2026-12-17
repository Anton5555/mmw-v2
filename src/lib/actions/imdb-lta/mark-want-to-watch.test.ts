import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  markWantToWatch: vi.fn(),
  after: vi.fn((callback: () => void) => {
    callback();
  }),
  notifyWantToWatch: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('next/server', () => ({ after: mocks.after }));
vi.mock('@/lib/api/imdb-lta', () => ({
  markWantToWatch: mocks.markWantToWatch,
}));
vi.mock('@/lib/api/imdb-lta-notifications', () => ({
  notifyWantToWatch: mocks.notifyWantToWatch,
}));

import { markWantToWatchAction } from './mark-want-to-watch';

describe('markWantToWatchAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.after.mockImplementation((callback: () => void) => {
      callback();
    });
    mocks.notifyWantToWatch.mockResolvedValue(undefined);
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(markWantToWatchAction(1)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.markWantToWatch).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5])('validates the movie id (%d)', async (movieId) => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    await expect(markWantToWatchAction(movieId)).resolves.toMatchObject({ ok: false });
    expect(mocks.markWantToWatch).not.toHaveBeenCalled();
  });

  it('pins for the session user, pings Telegram and revalidates', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    const result = { movieId: 7, skipped: true, wantToWatch: true };
    mocks.markWantToWatch.mockResolvedValue(result);

    await expect(markWantToWatchAction(7)).resolves.toEqual({ ok: true, ...result });
    expect(mocks.markWantToWatch).toHaveBeenCalledWith('u1', 7);
    expect(mocks.notifyWantToWatch).toHaveBeenCalledWith('u1', 7);
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/lote');
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/rate');
  });

  it('does not notify when the write fails', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    mocks.markWantToWatch.mockRejectedValue(new AppError('cerrado'));

    await expect(markWantToWatchAction(7)).resolves.toEqual({
      ok: false,
      error: 'cerrado',
    });
    expect(mocks.after).not.toHaveBeenCalled();
  });
});
