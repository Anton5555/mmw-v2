import { beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogRawFilters } from '@/lib/catalog-filters';
import { readMamWords } from '@/lib/movie-text-search/mam-words';
import { queVeoRawFilters, type QueVeoParams } from '@/lib/que-veo-filters';
import { PHRASE_DIRECTORS, PHRASES } from '@/lib/movie-text-search/phrases.fixture';
import * as parser from '@/lib/movie-text-search/parser';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  consumeRateLimit: vi.fn(),
  isModelConfigured: vi.fn(),
  askModel: vi.fn(),
  getListById: vi.fn(),
  hasListTitleMatch: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/rate-limit', () => ({ consumeRateLimit: mocks.consumeRateLimit }));
vi.mock('@/lib/movie-text-search/model', () => ({
  isModelConfigured: mocks.isModelConfigured,
  askModel: mocks.askModel,
}));
vi.mock('@/lib/api/movies', () => ({
  getDirectorNamesByFilms: vi.fn(async () => PHRASE_DIRECTORS),
  getMovieCountryCodes: vi.fn(async () => ['AR', 'FR', 'JP', 'KR']),
  getMovieKeywords: vi.fn(async () => []),
}));
vi.mock('@/lib/api/lists', () => ({
  getListById: mocks.getListById,
  hasListTitleMatch: mocks.hasListTitleMatch,
}));
vi.mock('@/lib/api/mam', () => ({
  hasMamTitleMatch: vi.fn(async () => false),
  getMamParticipants: vi.fn(async () => [
    { slug: 'ana-gomez', displayName: 'Ana', user: { name: 'Ana Gómez' } },
  ]),
}));
vi.mock('@/lib/api/member-names', () => ({
  getMemberNames: vi.fn(async () => ['Ana', 'ana-gomez', 'Ana Gómez']),
}));
vi.mock('@/lib/api/watch-availability', () => ({
  getUserWatchPrefs: vi.fn(async () => ({ country: 'AR', providerIds: [8] })),
}));

import { searchMamAction } from '../mam/search';
import { searchQueVeoAction } from '../que-veo/search';
import { searchListAction } from './search';

const NOT_UNDERSTOOD = 'No entendimos la búsqueda. Probá con los filtros.';

const noParams = {
  title: '',
  genre: [],
  country: [],
  director: [],
  decada: [],
  duracion: null,
  tema: [],
  desde: null,
  hasta: null,
  minutosMin: null,
  minutosMax: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.consumeRateLimit.mockResolvedValue({ allowed: true });
  mocks.isModelConfigured.mockReturnValue(true);
  mocks.askModel.mockResolvedValue(null);
  mocks.getListById.mockResolvedValue({ id: 4, name: 'Noches de Zulema' });
  mocks.hasListTitleMatch.mockResolvedValue(false);
});

describe('searchListAction', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(await searchListAction(4, 'terror')).toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.getListById).not.toHaveBeenCalled();
    expect(mocks.hasListTitleMatch).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, Number.NaN, '4' as unknown as number])(
    'rejects the list id %s before any read',
    async (id) => {
      expect(await searchListAction(id, 'terror')).toMatchObject({ ok: false });
      expect(mocks.getListById).not.toHaveBeenCalled();
      expect(mocks.hasListTitleMatch).not.toHaveBeenCalled();
    }
  );

  it('rejects a list that does not exist', async () => {
    mocks.getListById.mockResolvedValue(null);

    expect(await searchListAction(9, 'terror')).toEqual({
      ok: false,
      error: 'Lista no encontrada',
    });
    expect(mocks.getListById).toHaveBeenCalledWith({ id: 9 });
    expect(mocks.hasListTitleMatch).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('a title of the list wins: neither the parser nor the model runs', async () => {
    mocks.hasListTitleMatch.mockResolvedValue(true);
    const parse = vi.spyOn(parser, 'parseQuery');

    expect(await searchListAction(4, ' terror con submarinos ')).toEqual({
      ok: true,
      params: null,
    });
    expect(mocks.hasListTitleMatch).toHaveBeenCalledExactlyOnceWith(4, 'terror con submarinos');
    expect(parse).not.toHaveBeenCalled();
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
    parse.mockRestore();
  });

  it('"que no vi" hides the seen movies without sending anything', async () => {
    expect(await searchListAction(4, 'que no vi')).toEqual({
      ok: true,
      params: { ...noParams, ocultarVistas: true },
    });
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('drops the participant and the services words', async () => {
    mocks.isModelConfigured.mockReturnValue(false);

    expect(await searchListAction(4, 'terror que votó Ana en mis servicios')).toEqual({
      ok: true,
      params: { ...noParams, genre: ['Horror'] },
    });
  });

  it.each(['las que votó Ana', 'en mis servicios'])(
    'says it did not understand when only ignored words are left (%s)',
    async (text) => {
      expect(await searchListAction(4, text)).toEqual({ ok: false, error: NOT_UNDERSTOOD });
      expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
      expect(mocks.askModel).not.toHaveBeenCalled();
    }
  );

  it('the model gets the typed text without member names and nothing about the list', async () => {
    await searchListAction(4, 'algo raro con submarinos como le gusta a Ana Gómez');

    expect(mocks.askModel).toHaveBeenCalledOnce();
    const [sent, options] = mocks.askModel.mock.calls[0];
    expect(sent).toContain('submarinos');
    expect(sent).not.toMatch(/ana|g[oó]mez|zulema/i);
    expect(Object.keys(options).toSorted()).toEqual(['countries', 'year']);
  });

  it('logs only the error name when the title check fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.hasListTitleMatch.mockRejectedValue(new TypeError('terror con submarinos'));

    expect(await searchListAction(4, 'terror con submarinos')).toEqual({
      ok: false,
      error: 'No se pudo buscar. Probá con los filtros.',
    });
    expect(log).toHaveBeenCalledExactlyOnceWith('[list-search] title check failed:', 'TypeError');
    expect(mocks.askModel).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('reads the same movie filters as MAM and ¿Qué veo? from the same phrase', async () => {
    mocks.isModelConfigured.mockReturnValue(false);

    for (const { t } of Object.values(PHRASES).flat()) {
      // Lists and MAM read their own words ("que no vi") first.
      if (readMamWords(t, []).text !== t) continue;
      const list = await searchListAction(4, t);
      const mam = await searchMamAction(t);
      const queVeo = await searchQueVeoAction(t);
      const read = list.ok && list.params ? catalogRawFilters(list.params) : null;

      expect(read, t).toEqual(mam.ok && mam.params ? catalogRawFilters(mam.params) : null);
      expect(read, t).toEqual(
        queVeo.ok ? queVeoRawFilters(queVeo.params as QueVeoParams) : null
      );
    }
  });
});
