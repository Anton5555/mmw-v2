// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  markSeen: vi.fn(),
  setSeen: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/lib/actions/movies/mark-movies-seen', () => ({
  markMoviesSeenAction: mocks.markSeen,
}));
vi.mock('@/lib/actions/movies/set-movie-seen', () => ({
  setMovieSeenAction: mocks.setSeen,
}));
vi.mock('sonner', () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

import { SeenCheckButton } from './seen-check-button';
import {
  SelectableCard,
  SeenSelectionButton,
  SeenSelectionProvider,
} from './seen-selection';

const MOVIES = [
  { id: 1, title: 'Alien', seen: false },
  { id: 2, title: 'Brazil', seen: true },
  { id: 3, title: 'Casablanca', seen: false },
];

const grid = (movies = MOVIES) => (
  <SeenSelectionProvider movies={movies}>
    <SeenSelectionButton />
    {movies.map((movie) => (
      <SelectableCard key={movie.id} movieId={movie.id} title={movie.title}>
        <a href={`/mam/movie/${movie.id}`}>{movie.title}</a>
      </SelectableCard>
    ))}
  </SeenSelectionProvider>
);

const button = (name: string) => screen.getByRole('button', { name });
const queryButton = (name: string) => screen.queryByRole('button', { name });
const start = () => fireEvent.click(button('Seleccionar'));
const saveButton = () => button('Marcar como vistas');
const isOff = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';
/** A save that stays pending until `finish` is called. */
const deferSave = () => {
  let finish!: (result: { ok: boolean; error?: string }) => void;
  mocks.markSeen.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  return (result: { ok: boolean; error?: string }) => act(async () => finish(result));
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.markSeen.mockResolvedValue({ ok: true });
  mocks.setSeen.mockResolvedValue({ ok: true });
});

describe('seen selection', () => {
  it('saves only the picked ids, says how many and leaves the mode', async () => {
    render(grid());
    start();
    expect(isOff(saveButton())).toBe(true);
    fireEvent.click(saveButton());
    expect(mocks.markSeen).not.toHaveBeenCalled();

    fireEvent.click(button('Casablanca'));
    expect(button('Casablanca')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('1 seleccionada')).toBeInTheDocument();
    fireEvent.click(saveButton());

    await waitFor(() => expect(queryButton('Marcar como vistas')).toBeNull());
    expect(mocks.markSeen).toHaveBeenCalledExactlyOnceWith({ movieIds: [3] });
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Marcaste 1 película como vista');
    expect(button('Seleccionar')).toHaveFocus();
  });

  it('makes the card inert while selecting, without remounting it', () => {
    render(grid());
    const link = screen.getByRole('link', { name: 'Alien' });
    start();
    expect(link.closest('[inert]')).not.toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancelar' })[0]);
    expect(link.closest('[inert]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Alien' })).toBe(link);
  });

  it('cannot pick a seen movie', () => {
    render(grid());
    start();
    expect(queryButton('Brazil')).toBeNull();
    expect(screen.getByText('Brazil: ya vista')).toBeInTheDocument();
  });

  it('"Seleccionar todas" picks only the unseen ones', async () => {
    render(grid());
    start();
    fireEvent.click(button('Seleccionar todas'));
    expect(screen.getByText('2 seleccionadas')).toBeInTheDocument();
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(mocks.markSeen).toHaveBeenCalledWith({ movieIds: [1, 3] })
    );
    await waitFor(() =>
      expect(mocks.toastSuccess).toHaveBeenCalledWith('Marcaste 2 películas como vistas')
    );
  });

  it('keeps the mode, the selection and the focus after an error', async () => {
    const finish = deferSave();
    render(grid());
    start();
    fireEvent.click(button('Alien'));
    saveButton().focus();
    fireEvent.click(saveButton());
    await finish({ ok: false, error: 'No se pudo.' });
    expect(mocks.toastError).toHaveBeenCalledWith('No se pudo.');
    expect(button('Alien')).toHaveAttribute('aria-pressed', 'true');
    expect(isOff(saveButton())).toBe(false);
    expect(saveButton()).toHaveFocus();
  });

  it('freezes the picks while saving', async () => {
    const finish = deferSave();
    render(grid());
    start();
    fireEvent.click(button('Alien'));
    fireEvent.click(saveButton());

    expect(isOff(button('Casablanca'))).toBe(true);
    fireEvent.click(button('Casablanca'));
    fireEvent.click(button('Alien'));
    fireEvent.click(button('Seleccionar todas'));
    fireEvent.click(saveButton());
    expect(screen.getByText('1 seleccionada')).toBeInTheDocument();
    expect(button('Alien')).toHaveAttribute('aria-pressed', 'true');
    expect(mocks.markSeen).toHaveBeenCalledTimes(1);

    await finish({ ok: true });
  });

  it('does not close a newer session when a late save ends', async () => {
    const finish = deferSave();
    render(grid());
    start();
    fireEvent.click(button('Alien'));
    fireEvent.click(saveButton());
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancelar' })[0]);
    start();
    fireEvent.click(button('Casablanca'));
    button('Casablanca').focus();

    await finish({ ok: true });

    expect(button('Casablanca')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Casablanca')).toHaveFocus();
    expect(isOff(saveButton())).toBe(false);
  });

  it('has no bar when nothing is on screen', () => {
    const { rerender } = render(grid());
    start();
    rerender(grid([]));
    expect(queryButton('Marcar como vistas')).toBeNull();
  });

  it('leaves with Escape and forgets the picks', () => {
    render(grid());
    start();
    fireEvent.click(button('Alien'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(queryButton('Alien')).toBeNull();
    expect(button('Seleccionar')).toHaveFocus();
    start();
    expect(screen.getByText('0 seleccionadas')).toBeInTheDocument();
  });

  it('drops picks of movies no longer on screen', () => {
    const { rerender } = render(grid());
    start();
    fireEvent.click(button('Alien'));
    rerender(grid(MOVIES.slice(1)));
    rerender(grid());
    expect(button('Alien')).toHaveAttribute('aria-pressed', 'false');
  });

  it('cannot start when everything loaded is seen', () => {
    render(grid([MOVIES[1]]));
    expect(button('Seleccionar')).toHaveAttribute('aria-disabled', 'true');
    start();
    expect(queryButton('Marcar como vistas')).toBeNull();
  });
});

describe('eye button after a bulk mark', () => {
  it('shows seen when the server value comes back after an unmark', async () => {
    const { rerender } = render(<SeenCheckButton movieId={1} seen />);
    fireEvent.click(button('Quitar de vistas'));
    await waitFor(() => expect(mocks.setSeen).toHaveBeenCalled());

    rerender(<SeenCheckButton movieId={1} seen={false} />);
    rerender(<SeenCheckButton movieId={1} seen />);

    expect(button('Quitar de vistas')).toHaveAttribute('aria-pressed', 'true');
  });
});
