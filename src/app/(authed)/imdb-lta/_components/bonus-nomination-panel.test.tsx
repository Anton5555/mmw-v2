// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECTION_ERROR } from '@/lib/run-action';

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  lookup: vi.fn(),
  add: vi.fn(),
  searchTmdb: vi.fn(),
  importTmdb: vi.fn(),
  toastError: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt, src }: { alt: string; src: string }) => (
    <img alt={alt} src={src} />
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('@sentry/nextjs', () => ({ captureException: mocks.capture }));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: mocks.toastError },
}));
vi.mock('@/lib/actions/imdb-lta/bonus-nomination', () => ({
  searchBonusCandidatesAction: mocks.search,
  lookupBonusCandidateAction: mocks.lookup,
  addBonusNominationAction: mocks.add,
}));
vi.mock('@/lib/actions/movies/search-tmdb', () => ({
  searchTmdbMoviesAction: mocks.searchTmdb,
}));
vi.mock('@/lib/actions/movies/import-tmdb-movie', () => ({
  importTmdbMovieAction: mocks.importTmdb,
}));

import { BonusNominationPanel } from './bonus-nomination-panel';

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    title: 'Heat',
    originalTitle: 'Heat',
    originalLanguage: 'en',
    releaseDate: new Date('1995-12-15'),
    posterUrl: '',
    imdbId: 'tt0113277',
    tmdbId: 949,
    alreadyNominated: false,
    ...overrides,
  };
}

const tmdbResult = {
  tmdbId: 500,
  title: 'Ronin',
  originalTitle: 'Ronin',
  releaseDate: '1998-09-25',
  posterUrl: '',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function setup() {
  const user = userEvent.setup();
  render(<BonusNominationPanel mode="pick" endsAt="2027-01-01T02:59:00Z" />);
  const input = screen.getByRole('textbox', {
    name: 'Buscar tu película extra',
  });
  return { user, input };
}

const tmdbRow = () => screen.findByRole('button', { name: /Ronin/ });
const promptRow = { name: /¿No está\? Buscar en TMDB/ };

describe('BonusNominationPanel TMDB search', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.search.mockResolvedValue({ ok: true, candidates: [] });
    mocks.searchTmdb.mockResolvedValue({ ok: true, results: [tmdbResult] });
    mocks.importTmdb.mockResolvedValue({
      ok: true,
      movie: candidate({ id: 2, title: 'Ronin', imdbId: 'tt0122690' }),
    });
    mocks.lookup.mockResolvedValue({
      ok: true,
      lookup: {
        status: 'found',
        movie: candidate({ id: 2, title: 'Ronin', imdbId: 'tt0122690' }),
      },
    });
  });

  it('searches TMDB on its own when the database has no match', async () => {
    const { user, input } = setup();
    await user.type(input, 'ronin');

    expect(await tmdbRow()).toBeEnabled();
    expect(screen.getByText('De TMDB')).toBeInTheDocument();
    expect(mocks.searchTmdb).toHaveBeenCalledWith('ronin');
    expect(
      screen.queryByText('Sin resultados en nuestra base.')
    ).not.toBeInTheDocument();
  });

  it('does not search TMDB on its own when the database search failed', async () => {
    mocks.search.mockResolvedValue({ ok: false, error: 'x' });
    const { user, input } = setup();
    await user.type(input, 'ronin');

    await waitFor(() => expect(mocks.search).toHaveBeenCalled());
    expect(mocks.searchTmdb).not.toHaveBeenCalled();
  });

  it('with database matches searches TMDB only on click', async () => {
    mocks.search.mockResolvedValue({ ok: true, candidates: [candidate()] });
    const { user, input } = setup();
    await user.type(input, 'heat');

    const prompt = await screen.findByRole('button', promptRow);
    expect(screen.getByRole('button', { name: /Heat/ })).toBeEnabled();
    expect(mocks.searchTmdb).not.toHaveBeenCalled();

    await user.click(prompt);
    expect(await tmdbRow()).toBeInTheDocument();
  });

  it('hides TMDB results already listed from the database', async () => {
    mocks.search.mockResolvedValue({ ok: true, candidates: [candidate()] });
    mocks.searchTmdb.mockResolvedValue({
      ok: true,
      results: [{ ...tmdbResult, tmdbId: 949, title: 'Heat' }],
    });
    const { user, input } = setup();
    await user.type(input, 'heat');
    await user.click(await screen.findByRole('button', promptRow));

    expect(
      await screen.findByText(/TMDB no tiene otras coincidencias/)
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Heat/ })).toHaveLength(1);
  });

  it('imports a TMDB pick and opens the dialog without nominating', async () => {
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await user.click(await tmdbRow());

    expect(await screen.findByText('¿Sumás Ronin?')).toBeInTheDocument();
    expect(mocks.importTmdb).toHaveBeenCalledWith(500);
    expect(mocks.lookup).toHaveBeenCalledWith('tt0122690');
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it('shows an already nominated import as not pickable', async () => {
    mocks.lookup.mockResolvedValue({
      ok: true,
      lookup: {
        status: 'found',
        movie: candidate({ id: 2, title: 'Ronin', alreadyNominated: true }),
      },
    });
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await user.click(await tmdbRow());

    expect(await screen.findByText('Ya está en el pool')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ronin.*pool/ })).toBeDisabled();
    expect(screen.queryByText('¿Sumás Ronin?')).not.toBeInTheDocument();
  });

  it('blocks other picks while importing', async () => {
    const pending = deferred<unknown>();
    mocks.importTmdb.mockReturnValue(pending.promise);
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await user.click(await tmdbRow());

    expect(await tmdbRow()).toBeDisabled();
    await user.type(input, '{Enter}');
    expect(mocks.lookup).not.toHaveBeenCalled();
  });

  it('shows the import error message', async () => {
    mocks.importTmdb.mockResolvedValue({ ok: false, error: 'Sin ID de IMDb' });
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await user.click(await tmdbRow());

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith('Sin ID de IMDb')
    );
    expect(await tmdbRow()).toBeEnabled();
  });

  it('reports an import network failure', async () => {
    const failure = new Error('offline');
    mocks.importTmdb.mockRejectedValue(failure);
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await user.click(await tmdbRow());

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(mocks.capture).toHaveBeenCalledWith(failure);
  });

  it('offers a retry when TMDB fails', async () => {
    mocks.searchTmdb.mockResolvedValueOnce({ ok: false, error: 'x' });
    const { user, input } = setup();
    await user.type(input, 'ronin');

    expect(
      await screen.findByText(/No pudimos buscar en TMDB/)
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', promptRow));
    expect(await tmdbRow()).toBeInTheDocument();
  });

  it('ignores a TMDB response for an older query', async () => {
    const old = deferred<unknown>();
    mocks.searchTmdb.mockReturnValueOnce(old.promise);
    mocks.searchTmdb.mockResolvedValue({ ok: true, results: [] });
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await waitFor(() => expect(mocks.searchTmdb).toHaveBeenCalledTimes(1));

    await user.type(input, 'x');
    expect(
      await screen.findByText(/Tampoco la encontramos en TMDB/)
    ).toBeInTheDocument();
    await act(async () => old.resolve({ ok: true, results: [tmdbResult] }));
    expect(
      screen.queryByRole('button', { name: /Ronin/ })
    ).not.toBeInTheDocument();
  });

  it('does not open the dialog for an import finished after the query changed', async () => {
    const pending = deferred<unknown>();
    mocks.importTmdb.mockReturnValue(pending.promise);
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await user.click(await tmdbRow());
    await user.type(input, 'x');

    await act(async () =>
      pending.resolve({ ok: true, movie: candidate({ title: 'Ronin' }) })
    );
    expect(screen.queryByText('¿Sumás Ronin?')).not.toBeInTheDocument();
  });

  it('searches TMDB on Enter for a name we do not have', async () => {
    mocks.lookup.mockResolvedValue({
      ok: true,
      lookup: { status: 'need_imdb_id', message: 'Pegá el ID' },
    });
    const { user, input } = setup();
    await user.type(input, 'ronin{Enter}');

    expect(await tmdbRow()).toBeInTheDocument();
    expect(screen.queryByText('Pegá el ID')).not.toBeInTheDocument();
    expect(mocks.searchTmdb).toHaveBeenCalledTimes(1);
  });

  it('keeps a running TMDB search on Enter', async () => {
    const pending = deferred<unknown>();
    mocks.searchTmdb.mockReturnValue(pending.promise);
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await screen.findByText('No está en nuestra base, buscando en TMDB…');
    await user.type(input, '{Enter}');

    expect(mocks.lookup).not.toHaveBeenCalled();
    await act(async () =>
      pending.resolve({ ok: true, results: [tmdbResult] })
    );
    expect(await tmdbRow()).toBeInTheDocument();
  });

  it('looks up an IMDb id on Enter without searching TMDB', async () => {
    const { user, input } = setup();
    await user.type(input, 'tt0122690{Enter}');

    expect(await screen.findByText('¿Sumás Ronin?')).toBeInTheDocument();
    expect(mocks.searchTmdb).not.toHaveBeenCalled();
  });

  it('disables database rows while an Enter lookup is running', async () => {
    mocks.search.mockResolvedValue({ ok: true, candidates: [candidate()] });
    const pending = deferred<unknown>();
    mocks.lookup.mockReturnValue(pending.promise);
    const { user, input } = setup();
    await user.type(input, 'heat');
    const row = await screen.findByRole('button', { name: /Heat/ });
    await user.type(input, '{Enter}');

    expect(row).toBeDisabled();
    await act(async () =>
      pending.resolve({ ok: false, error: 'No pudimos' })
    );
    expect(row).toBeEnabled();
  });

  it('clears an old Enter error when a TMDB search starts', async () => {
    mocks.search.mockResolvedValue({ ok: true, candidates: [candidate()] });
    mocks.lookup.mockResolvedValue({ ok: false, error: 'Error de Enter' });
    const { user, input } = setup();
    await user.type(input, 'heat');
    await screen.findByRole('button', promptRow);
    await user.type(input, '{Enter}');
    expect(await screen.findByText('Error de Enter')).toBeInTheDocument();

    await user.click(screen.getByRole('button', promptRow));
    expect(await tmdbRow()).toBeInTheDocument();
    expect(screen.queryByText('Error de Enter')).not.toBeInTheDocument();
  });

  it.each([
    [
      'returns ok: false',
      () => mocks.search.mockResolvedValue({ ok: false, error: 'Falló' }),
      'Falló',
    ],
    [
      'throws',
      () => mocks.search.mockRejectedValue(new Error('offline')),
      'No se pudo buscar. Probá de nuevo.',
    ],
  ])('says so when the database search %s', async (_, arrange, text) => {
    arrange();
    const { user, input } = setup();
    await user.type(input, 'ronin');

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(
      screen.queryByText('Sin resultados en nuestra base.')
    ).not.toBeInTheDocument();
    expect(mocks.searchTmdb).not.toHaveBeenCalled();
  });

  it('opens no dialog for an Enter lookup resolved after the query changed', async () => {
    const pending = deferred<unknown>();
    mocks.lookup.mockReturnValue(pending.promise);
    const { user, input } = setup();
    await user.type(input, 'tt0122690{Enter}');
    await user.type(input, '1');

    await act(async () =>
      pending.resolve({
        ok: true,
        lookup: { status: 'found', movie: candidate({ title: 'Ronin' }) },
      })
    );
    expect(screen.queryByText('¿Sumás Ronin?')).not.toBeInTheDocument();
  });

  it('shows the lookup error after an import and opens no dialog', async () => {
    mocks.lookup.mockResolvedValue({ ok: false, error: 'Falló la consulta' });
    const { user, input } = setup();
    await user.type(input, 'ronin');
    await user.click(await tmdbRow());

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith('Falló la consulta')
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('disables the other rows while importing', async () => {
    mocks.search.mockResolvedValue({ ok: true, candidates: [candidate()] });
    mocks.searchTmdb.mockResolvedValue({
      ok: true,
      results: [
        tmdbResult,
        {
          ...tmdbResult,
          tmdbId: 501,
          title: 'Spartan',
          originalTitle: 'Spartan',
        },
      ],
    });
    mocks.importTmdb.mockReturnValue(deferred<unknown>().promise);
    const { user, input } = setup();
    await user.type(input, 'heat');
    await user.click(await screen.findByRole('button', promptRow));
    await user.click(await tmdbRow());

    expect(screen.getByRole('button', { name: /Spartan/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Heat/ })).toBeDisabled();
  });
});
