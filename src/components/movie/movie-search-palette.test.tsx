// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  hrefAction: vi.fn(),
  openMovie: vi.fn(),
  push: vi.fn(),
  context: vi.fn(),
}));

vi.mock('@/lib/actions/movies/search-movies', () => ({
  searchMoviesAction: mocks.search,
  getMoviePrimaryHrefAction: mocks.hrefAction,
}));
vi.mock('@/lib/actions/movies/palette-context', () => ({
  getPaletteContextAction: mocks.context,
}));
vi.mock('./movie-sheet-host', () => ({ useOpenMovieSheet: () => mocks.openMovie }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

import { MovieSearchProvider } from './movie-search-palette';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.context.mockResolvedValue({
    ok: true,
    lists: [
      { id: 7, name: 'Terror clásico', status: 'PUBLISHED' },
      { id: 8, name: 'Comedia abierta', status: 'OPEN' },
    ],
    hasMamParticipant: true,
    ltaRatingOpen: true,
  });
  mocks.search.mockResolvedValue({ ok: true, results: [] });
});

const setup = () =>
  render(
    <MovieSearchProvider>
      <p>app</p>
    </MovieSearchProvider>
  );

const type = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText(/Buscá una película, lista/), {
    target: { value },
  });

const flush = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 300));
  });
};

describe('MovieSearchPalette', () => {
  it('opens with Ctrl+K and Meta+K', () => {
    setup();
    expect(screen.queryByPlaceholderText(/Buscá una película, lista/)).toBeNull();

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(screen.getByPlaceholderText(/Buscá una película, lista/)).toBeTruthy();

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(screen.queryByPlaceholderText(/Buscá una película, lista/)).toBeNull();

    fireEvent.keyDown(document, { key: 'K', metaKey: true });
    expect(screen.getByPlaceholderText(/Buscá una película, lista/)).toBeTruthy();
  });

  it('reopening after closing with Ctrl+K shows an empty input', () => {
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    type('heat');
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });

    const input = screen.getByPlaceholderText(/Buscá una película, lista/) as HTMLInputElement;
    expect(input.value).toBe('');
  });

  it('shows the suggested commands for an empty input', async () => {
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await flush();
    expect(screen.getByText('Ir a')).toBeTruthy();
    expect(screen.getByText('Mis picks del MAM')).toBeTruthy();
    expect(screen.getByText('Lote actual de IMDB LTA')).toBeTruthy();
    expect(screen.getByText('Calendario')).toBeTruthy();
    expect(screen.queryByText('Escribí al menos 2 letras.')).toBeNull();
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it('filters commands and lists from 1 character without searching movies', async () => {
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await flush();
    type('c');
    await flush();
    expect(screen.getByText('Calendario')).toBeTruthy();
    expect(screen.getByText('Terror clásico')).toBeTruthy();
    expect(screen.queryByText('Mi Top del Año')).toBeNull();
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it('selecting a list pushes its page and shows the Abierta tag', async () => {
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await flush();
    type('comedia');
    await flush();
    expect(screen.getByText('Abierta')).toBeTruthy();
    fireEvent.click(screen.getByText('Comedia abierta'));
    expect(mocks.push).toHaveBeenCalledWith('/lists/8');
  });

  it('Ctrl+Enter on a movie still goes through getMoviePrimaryHrefAction', async () => {
    mocks.hrefAction.mockResolvedValue({ ok: true, href: '/mam/42' });
    mocks.search.mockResolvedValue({
      ok: true,
      results: [
        {
          id: 42,
          title: 'Zzyzx',
          originalTitle: 'Zzyzx',
          originalLanguage: 'en',
          year: 1995,
          posterUrl: 'https://img.example.com/p.jpg',
          mamRank: null,
          inPublishedList: false,
        },
      ],
    });
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await flush();
    type('zzyzx');
    await flush();
    fireEvent.keyDown(screen.getByPlaceholderText(/Buscá una película, lista/), {
      key: 'Enter',
      ctrlKey: true,
    });
    await flush();
    expect(mocks.hrefAction).toHaveBeenCalledWith(42);
    expect(mocks.push).toHaveBeenCalledWith('/mam/42');
  });

  it('opens the sheet for the selected result', async () => {
    mocks.search.mockResolvedValue({
      ok: true,
      results: [
        {
          id: 42,
          title: 'Heat',
          originalTitle: 'Heat',
          originalLanguage: 'en',
          year: 1995,
          posterUrl: 'https://img.example.com/p.jpg',
          mamRank: 12,
          inPublishedList: false,
        },
      ],
    });
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    type('heat');
    await flush();

    expect(screen.getByText('MAM #12')).toBeTruthy();
    fireEvent.click(screen.getByText('Heat'));
    expect(mocks.openMovie).toHaveBeenCalledWith(42);
  });

  it('shows the empty state copy when nothing matches', async () => {
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    type('zzzz');
    await flush();

    expect(screen.getByText('No encontramos nada.')).toBeTruthy();
    expect(
      screen.getByText('Buscamos solo entre las películas que ya están en la app.')
    ).toBeTruthy();
  });

  it('shows the error copy when the search fails', async () => {
    mocks.search.mockResolvedValue({ ok: false, error: 'x' });
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    type('heat');
    await flush();

    expect(screen.getByText('No se pudo buscar. Probá de nuevo.')).toBeTruthy();
  });
});
