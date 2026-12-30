// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  hrefAction: vi.fn(),
  openMovie: vi.fn(),
  push: vi.fn(),
  context: vi.fn(),
  queVeo: vi.fn(),
}));

vi.mock('@/lib/actions/que-veo/search', () => ({ searchQueVeoAction: mocks.queVeo }));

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

  it('shows the error copy when the search fails', async () => {
    mocks.search.mockResolvedValue({ ok: false, error: 'x' });
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    type('heat');
    await flush();

    expect(screen.getByText('No se pudo buscar. Probá de nuevo.')).toBeTruthy();
  });
});

describe('MovieSearchPalette: search in ¿Qué veo?', () => {
  const filtersRow = {
    kind: 'filters',
    href: '/que-veo?disponible=pais&genero=Thriller&pais=KR',
    labels: ['Suspenso', 'Corea del Sur'],
  };
  const ask = { kind: 'ask', privacyNote: true };
  const movie = {
    id: 42,
    title: 'Heat',
    originalTitle: 'Heat',
    originalLanguage: 'en',
    year: 1995,
    posterUrl: '',
    mamRank: null,
    inPublishedList: false,
  };
  const href = '/que-veo?disponible=pais&genero=Horror';

  const search = async (text: string, row: object, results: object[] = []) => {
    mocks.search.mockResolvedValue({ ok: true, results, row });
    setup();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await flush();
    type(text);
    await flush();
  };

  const input = () => screen.getByPlaceholderText(/Buscá una película, lista/);

  const deferred = () => {
    let resolve = (_value: object) => {};
    const promise = new Promise<object>((r) => {
      resolve = r;
    });
    mocks.queVeo.mockReturnValue(promise);
    return (value: object) => act(async () => resolve(value));
  };

  it('goes under the titles and is not the default highlight', async () => {
    await search('thriller coreano', filtersRow, [movie]);

    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toHaveLength(2);
    expect(options[1]).toBe('Buscar: Suspenso · Corea del Sur');
    expect(screen.getByText('Buscar en ¿Qué veo?')).toBeTruthy();
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(mocks.openMovie).toHaveBeenCalledWith(42);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('opens ¿Qué veo? with all services on Enter, without asking', async () => {
    await search('thriller coreano', filtersRow);

    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(mocks.push).toHaveBeenCalledWith(filtersRow.href);
    expect(mocks.queVeo).not.toHaveBeenCalled();
  });

  it.each([false, true])('asks only when chosen (Ctrl: %s), then navigates', async (ctrlKey) => {
    mocks.queVeo.mockResolvedValue({ ok: true, href });
    await search('nenes malditos', ask);

    expect(screen.getByText('Buscar «nenes malditos» en ¿Qué veo?')).toBeTruthy();
    expect(screen.getByText(/se procesa con Cloudflare/)).toBeTruthy();
    expect(screen.queryByText('No encontramos nada.')).toBeNull();
    expect(mocks.queVeo).not.toHaveBeenCalled();

    fireEvent.keyDown(input(), { key: 'Enter', ctrlKey });
    await flush();

    expect(mocks.queVeo).toHaveBeenCalledWith('nenes malditos');
    expect(mocks.push).toHaveBeenCalledWith(href);
  });

  it('shows no note without the model key', async () => {
    await search('nenes malditos', { kind: 'ask', privacyNote: false });

    expect(screen.queryByText(/Cloudflare/)).toBeNull();
  });

  it('says it is searching, asks once, and stays open when nothing is understood', async () => {
    const answer = deferred();
    await search('nenes malditos', ask);

    fireEvent.keyDown(input(), { key: 'Enter' });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(screen.getByRole('status').textContent).toBe('Buscando…');
    expect(mocks.queVeo).toHaveBeenCalledOnce();

    await answer({ ok: false, error: 'No entendimos la búsqueda. Probá con los filtros.' });

    expect(screen.getByRole('status').textContent).toBe(
      'No entendimos la búsqueda. Probá con los filtros.'
    );
    expect(input()).toBeTruthy();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('shows a connection message when the call fails', async () => {
    mocks.queVeo.mockRejectedValue(new Error('offline'));
    await search('nenes malditos', ask);

    fireEvent.keyDown(input(), { key: 'Enter' });
    await flush();

    expect(screen.getByRole('status').textContent).toBe('No se pudo conectar. Probá de nuevo.');
  });

  it.each([
    ['the text changed', () => type('otra cosa')],
    ['the palette closed', () => fireEvent.keyDown(document, { key: 'k', ctrlKey: true })],
  ])('ignores a late answer after %s', async (_why, leave) => {
    const answer = deferred();
    await search('nenes malditos', ask);
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(mocks.queVeo).toHaveBeenCalledOnce();

    mocks.search.mockResolvedValue({ ok: true, results: [], row: null });
    leave();
    await flush();
    await answer({ ok: true, href });

    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.queryByText(/nenes malditos/)).toBeNull();
  });

  // jsdom has no animations, so Radix would unmount the body at once.
  const realStyle = window.getComputedStyle.bind(window);
  afterEach(() => {
    vi.spyOn(window, 'getComputedStyle').mockRestore();
  });
  const withExitAnimation = () => {
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      const style = realStyle(element);
      Object.defineProperty(style, 'animationName', {
        configurable: true,
        get: () => (element.getAttribute('data-state') === 'closed' ? 'exit' : 'enter'),
      });
      return style;
    });
  };

  it('ignores an answer that arrives while the dialog is closing', async () => {
    withExitAnimation();
    const answer = deferred();
    await search('nenes malditos', ask);
    fireEvent.keyDown(input(), { key: 'Enter' });

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    // Still on screen, though closed.
    expect(input()).toBeTruthy();
    await answer({ ok: true, href });

    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('can ask again when reopened before the dialog is gone', async () => {
    withExitAnimation();
    deferred();
    await search('nenes malditos', ask);
    fireEvent.keyDown(input(), { key: 'Enter' });

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(mocks.queVeo).toHaveBeenCalledTimes(2);
  });
});
