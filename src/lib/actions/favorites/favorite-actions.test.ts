import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateTag } from 'next/cache';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  placeFavorite: vi.fn(),
  removeFavorite: vi.fn(),
  setFavoriteNote: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/member-favorites', () => ({
  placeFavorite: mocks.placeFavorite,
  removeFavorite: mocks.removeFavorite,
  setFavoriteNote: mocks.setFavoriteNote,
}));

import { placeFavoriteAction } from './place-favorite';
import { removeFavoriteAction } from './remove-favorite';
import { setFavoriteNoteAction } from './set-favorite-note';

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ana', role: 'user' } });
});

const calls = [
  [
    'place',
    mocks.placeFavorite,
    () => placeFavoriteAction({ movieId: 1, list: 'PODIUM', position: 1 }),
    () => placeFavoriteAction({ movieId: 1, list: 'PODIUM', position: 6 }),
  ],
  [
    'remove',
    mocks.removeFavorite,
    () => removeFavoriteAction({ movieId: 1 }),
    () => removeFavoriteAction({ movieId: -1 }),
  ],
  [
    'note',
    mocks.setFavoriteNote,
    () => setFavoriteNoteAction({ movieId: 1, note: 'Hola' }),
    () => setFavoriteNoteAction({ movieId: 1, note: 'a'.repeat(141) }),
  ],
] as const;

describe('favourite actions', () => {
  it.each(calls)('%s refuses without a session', async (_name, write, valid) => {
    mocks.getSession.mockResolvedValueOnce(null);

    expect(await valid()).toMatchObject({ ok: false });
    expect(write).not.toHaveBeenCalled();
  });

  it.each(calls)('%s refuses invalid input', async (_name, write, _valid, invalid) => {
    expect(await invalid()).toMatchObject({ ok: false });
    expect(write).not.toHaveBeenCalled();
  });

  it.each(calls)('%s writes as the session user and updates their tag', async (_name, write, valid) => {
    expect(await valid()).toMatchObject({ ok: true });
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1' }));
    expect(updateTag).toHaveBeenCalledWith('favorites:u1');
  });

  it('ignores a userId sent by the client', async () => {
    await removeFavoriteAction({ movieId: 1, userId: 'u2' } as { movieId: number });

    expect(mocks.removeFavorite).toHaveBeenCalledWith({ movieId: 1, userId: 'u1' });
  });

  it('turns a blank note into none', async () => {
    await setFavoriteNoteAction({ movieId: 1, note: '   ' });

    expect(mocks.setFavoriteNote).toHaveBeenCalledWith({ movieId: 1, userId: 'u1', note: null });
  });
});
