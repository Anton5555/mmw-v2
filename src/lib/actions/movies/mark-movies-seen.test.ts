import { updateTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  createMany: vi.fn(),
  untouched: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/db', () => ({
  prisma: {
    movieSeen: { createMany: mocks.createMany },
    imdbLtaSkip: { create: mocks.untouched, createMany: mocks.untouched, deleteMany: mocks.untouched },
    imdbLtaRating: { create: mocks.untouched, createMany: mocks.untouched, deleteMany: mocks.untouched },
  },
}));

import { markMoviesSeenAction } from './mark-movies-seen';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.createMany.mockResolvedValue({ count: 0 });
});

describe('markMoviesSeenAction', () => {
  it('rejects a signed-out caller and writes nothing', async () => {
    mocks.getSession.mockResolvedValue(null);
    const result = await markMoviesSeenAction({ movieIds: [1] });
    expect(result).toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.createMany).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty list', []],
    ['more than 1000 ids', Array.from({ length: 1001 }, (_, i) => i + 1)],
    ['zero', [1, 0]],
    ['a negative id', [-1]],
    ['a decimal', [1.5]],
    ['an id over INT4', [2_147_483_648]],
    ['NaN', [Number.NaN]],
    ['a string', ['1'] as unknown as number[]],
  ])('rejects %s', async (_name, movieIds) => {
    const result = await markMoviesSeenAction({ movieIds });
    expect(result).toEqual({ ok: false, error: 'Películas inválidas.' });
    expect(mocks.createMany).not.toHaveBeenCalled();
  });

  it('marks only for the session user, even if the input names another', async () => {
    const input = { movieIds: [5, 6], userId: 'u2' };
    await expect(markMoviesSeenAction(input)).resolves.toEqual({ ok: true });
    expect(mocks.createMany).toHaveBeenCalledExactlyOnceWith({
      data: [
        { userId: 'u1', movieId: 5 },
        { userId: 'u1', movieId: 6 },
      ],
      skipDuplicates: true,
    });
    expect(updateTag).toHaveBeenCalledWith('seen:u1');
  });

  it('is idempotent and dedupes ids', async () => {
    await markMoviesSeenAction({ movieIds: [5, 5, 6, 5] });
    expect(mocks.createMany).toHaveBeenCalledWith({
      data: [
        { userId: 'u1', movieId: 5 },
        { userId: 'u1', movieId: 6 },
      ],
      skipDuplicates: true,
    });
  });

  it('reports an unknown movie in Spanish and does not refresh', async () => {
    mocks.createMany.mockRejectedValue(Object.assign(new Error('fk'), { code: 'P2003' }));
    await expect(markMoviesSeenAction({ movieIds: [99] })).resolves.toEqual({
      ok: false,
      error: 'No encontramos alguna de esas películas.',
    });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('does not touch IMDB LTA tables', async () => {
    await markMoviesSeenAction({ movieIds: [5] });
    expect(mocks.untouched).not.toHaveBeenCalled();
  });
});
