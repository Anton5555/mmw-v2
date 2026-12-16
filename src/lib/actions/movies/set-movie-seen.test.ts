import { updateTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
  untouched: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/db', () => ({
  prisma: {
    movieSeen: { upsert: mocks.upsert, deleteMany: mocks.deleteMany },
    imdbLtaSkip: { create: mocks.untouched, upsert: mocks.untouched, deleteMany: mocks.untouched },
    imdbLtaRating: { create: mocks.untouched, upsert: mocks.untouched, deleteMany: mocks.untouched },
  },
}));

import { setMovieSeenAction } from './set-movie-seen';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.upsert.mockResolvedValue({});
  mocks.deleteMany.mockResolvedValue({ count: 0 });
});

describe('setMovieSeenAction', () => {
  it('rejects an unauthenticated caller', async () => {
    mocks.getSession.mockResolvedValue(null);
    const result = await setMovieSeenAction({ movieId: 1, seen: true });
    expect(result.ok).toBe(false);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, 2_147_483_648, Number.NaN])('rejects movieId %s', async (movieId) => {
    const result = await setMovieSeenAction({ movieId, seen: true });
    expect(result.ok).toBe(false);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('marks seen for the session user only (idempotent upsert)', async () => {
    await expect(setMovieSeenAction({ movieId: 5, seen: true })).resolves.toEqual({ ok: true });
    await setMovieSeenAction({ movieId: 5, seen: true });
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_movieId: { userId: 'u1', movieId: 5 } },
      })
    );
    expect(updateTag).toHaveBeenCalledWith('seen:u1');
  });

  it('unmarking when not seen is a no-op that succeeds', async () => {
    await expect(setMovieSeenAction({ movieId: 5, seen: false })).resolves.toEqual({ ok: true });
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', movieId: 5 } });
    expect(updateTag).toHaveBeenCalledWith('seen:u1');
  });

  it('reports an unknown movie (FK violation) in Spanish', async () => {
    mocks.upsert.mockRejectedValue(Object.assign(new Error('fk'), { code: 'P2003' }));
    await expect(setMovieSeenAction({ movieId: 99, seen: true })).resolves.toEqual({
      ok: false,
      error: 'No encontramos esa película.',
    });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('does not touch IMDB LTA tables', async () => {
    await setMovieSeenAction({ movieId: 5, seen: true });
    await setMovieSeenAction({ movieId: 5, seen: false });
    expect(mocks.untouched).not.toHaveBeenCalled();
  });
});
