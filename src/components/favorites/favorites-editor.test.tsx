// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyFavorites } from '@/lib/api/member-favorites';

const mocks = vi.hoisted(() => ({ setNote: vi.fn(), refresh: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/components/movie-search', () => ({ MovieSearch: () => null }));
vi.mock('@/lib/actions/favorites/place-favorite', () => ({ placeFavoriteAction: vi.fn() }));
vi.mock('@/lib/actions/favorites/remove-favorite', () => ({ removeFavoriteAction: vi.fn() }));
vi.mock('@/lib/actions/favorites/set-favorite-note', () => ({
  setFavoriteNoteAction: mocks.setNote,
}));

import { FavoritesEditor } from './favorites-editor';

const withNote = (note: string | null): MyFavorites => ({
  podium: [
    {
      id: 1,
      title: 'Heat',
      originalTitle: 'Heat',
      originalLanguage: 'en',
      releaseDate: new Date('1995-12-15'),
      posterUrl: '',
      imdbId: 'tt0113277',
      tmdbId: 949,
      note,
    },
  ],
  runnersUp: [],
});

const field = () => screen.getByLabelText<HTMLInputElement>('Nota sobre Heat');

async function write(note: string) {
  fireEvent.change(field(), { target: { value: note } });
  await act(async () => {
    fireEvent.blur(field());
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setNote.mockResolvedValue({ ok: true });
});

describe('podium note', () => {
  it('saves going back to the old text before the first save shows, and keeps it', async () => {
    const { rerender } = render(<FavoritesEditor data={withNote(null)} />);

    await write('A');
    await write('');
    expect(mocks.setNote.mock.calls).toEqual([
      [{ movieId: 1, note: 'A' }],
      [{ movieId: 1, note: '' }],
    ]);

    rerender(<FavoritesEditor data={withNote('A')} />);
    expect(field().value).toBe('');
    rerender(<FavoritesEditor data={withNote(null)} />);
    expect(field().value).toBe('');
  });

  it('does not save an unchanged note, and follows the server when nothing is pending', async () => {
    const { rerender } = render(<FavoritesEditor data={withNote('A')} />);

    await write('A ');
    expect(mocks.setNote).not.toHaveBeenCalled();

    rerender(<FavoritesEditor data={withNote('B')} />);
    expect(field().value).toBe('B');
  });

  it('tries again on the next blur after a failed save', async () => {
    mocks.setNote.mockResolvedValueOnce({ ok: false, error: 'No' });
    render(<FavoritesEditor data={withNote(null)} />);

    await write('A');
    await write('A');
    expect(mocks.setNote).toHaveBeenCalledTimes(2);
  });
});
