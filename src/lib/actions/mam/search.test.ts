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
  hasMamTitleMatch: vi.fn(),
  getUserWatchPrefs: vi.fn(),
  getMemberNames: vi.fn(),
  directors: [] as string[],
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/rate-limit', () => ({ consumeRateLimit: mocks.consumeRateLimit }));
vi.mock('@/lib/movie-text-search/model', () => ({
  isModelConfigured: mocks.isModelConfigured,
  askModel: mocks.askModel,
}));
vi.mock('@/lib/api/movies', () => ({
  getDirectorNamesByFilms: vi.fn(async () => mocks.directors),
  getMovieCountryCodes: vi.fn(async () => ['AR', 'FR', 'JP', 'KR']),
  getMovieKeywords: vi.fn(async () => []),
}));
vi.mock('@/lib/api/mam', () => ({
  hasMamTitleMatch: mocks.hasMamTitleMatch,
  getMamParticipants: vi.fn(async () => [
    { slug: 'ana-gomez', displayName: 'Ana', user: { name: 'Ana Gómez' } },
  ]),
}));
vi.mock('@/lib/api/member-names', () => ({ getMemberNames: mocks.getMemberNames }));
vi.mock('@/lib/api/watch-availability', () => ({
  getUserWatchPrefs: mocks.getUserWatchPrefs,
}));

import { searchQueVeoAction } from '../que-veo/search';
import { searchMamAction } from './search';

const NOT_UNDERSTOOD = 'No entendimos la búsqueda. Probá con los filtros.';

const noParams = {
  title: '',
  imdb: '',
  participants: [],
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
  page: null,
};

beforeEach(() => {
  mocks.directors = PHRASE_DIRECTORS;
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.consumeRateLimit.mockResolvedValue({ allowed: true });
  mocks.isModelConfigured.mockReturnValue(true);
  mocks.askModel.mockResolvedValue(null);
  mocks.hasMamTitleMatch.mockResolvedValue(false);
  mocks.getMemberNames.mockResolvedValue(['Ana', 'ana-gomez', 'Ana Gómez']);
  mocks.getUserWatchPrefs.mockResolvedValue({ country: 'AR', providerIds: [8] });
});

describe('searchMamAction', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(await searchMamAction('terror')).toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.hasMamTitleMatch).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it.each([
    ['  ', 'Escribí qué querés ver.'],
    ['a'.repeat(201), 'Escribí hasta 200 caracteres.'],
  ])('rejects invalid text (%#)', async (text, error) => {
    expect(await searchMamAction(text)).toEqual({ ok: false, error });
    expect(mocks.hasMamTitleMatch).not.toHaveBeenCalled();
  });

  it('a title match never reaches the parser or the model', async () => {
    mocks.hasMamTitleMatch.mockResolvedValue(true);
    const parse = vi.spyOn(parser, 'parseQuery');

    expect(await searchMamAction(' terror con submarinos ')).toEqual({ ok: true, params: null });
    expect(mocks.hasMamTitleMatch).toHaveBeenCalledWith('terror con submarinos');
    expect(parse).not.toHaveBeenCalled();
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
    parse.mockRestore();
  });

  it.each([
    ['Drama', { genre: ['Drama'] }],
    ['Francia', { country: ['FR'] }],
    ['1917', { desde: 1917, hasta: 1917 }],
  ])('"%s" is a title when a movie matches, and filters when none does', async (text, found) => {
    mocks.hasMamTitleMatch.mockResolvedValueOnce(true);

    expect(await searchMamAction(text)).toEqual({ ok: true, params: null });
    expect(await searchMamAction(text)).toEqual({ ok: true, params: { ...noParams, ...found } });
  });

  it('sets the switches and the participants without sending anything', async () => {
    expect(await searchMamAction('las que votó Ana que no vi en mis servicios')).toEqual({
      ok: true,
      params: {
        ...noParams,
        participants: ['ana-gomez'],
        ocultarVistas: true,
        disponible: 'servicios',
      },
    });
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('leaves availability alone when the member picked no services', async () => {
    mocks.getUserWatchPrefs.mockResolvedValue({ country: 'AR', providerIds: [] });

    const result = await searchMamAction('terror en mis servicios');

    expect(result).toEqual({ ok: true, params: { ...noParams, genre: ['Horror'] } });
  });

  it('shares the daily counter with ¿Qué veo?', async () => {
    await searchMamAction('terror con submarinos');

    expect(mocks.consumeRateLimit).toHaveBeenCalledExactlyOnceWith('que-veo-search:u1', {
      windowMs: 24 * 60 * 60_000,
      max: 20,
    });
  });

  it.each([searchMamAction, searchQueVeoAction])(
    'the model receives no participant name (%#)',
    async (action) => {
      await action('algo raro con submarinos como le gusta a Ana Gómez');

      expect(mocks.askModel).toHaveBeenCalledOnce();
      expect(mocks.askModel.mock.calls[0][0]).toContain('submarinos');
      expect(mocks.askModel.mock.calls[0][0]).not.toMatch(/ana|g[oó]mez/i);
    }
  );

  it.each([searchMamAction, searchQueVeoAction])(
    'removes a member who is no participant (%#)',
    async (action) => {
      mocks.getMemberNames.mockResolvedValue(['Zulema Quiroga', 'zulema-quiroga']);

      await action('algo raro con submarinos para Zulema Quiroga');

      expect(mocks.askModel).toHaveBeenCalledOnce();
      expect(mocks.askModel.mock.calls[0][0]).toContain('submarinos');
      expect(mocks.askModel.mock.calls[0][0]).not.toMatch(/zulema|quiroga/i);
    }
  );

  it.each([searchMamAction, searchQueVeoAction])(
    'does not call the model when the names cannot be read (%#)',
    async (action) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      mocks.getMemberNames.mockRejectedValue(new TypeError('terror con submarinos'));

      expect(await action('terror con submarinos')).toMatchObject({ ok: true });
      expect(mocks.askModel).not.toHaveBeenCalled();
      expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledExactlyOnceWith(
        '[que-veo-search] member names failed:',
        'TypeError'
      );
      log.mockRestore();
    }
  );

  it('reads the names only when the model is about to be asked', async () => {
    await searchMamAction('terror argentino');

    expect(mocks.getMemberNames).not.toHaveBeenCalled();
  });

  it.each([searchMamAction, searchQueVeoAction])(
    'an IMDb ID reaches neither the parser nor the model (%#)',
    async (action) => {
      const parse = vi.spyOn(parser, 'parseQuery');

      expect(await action(' TT0111161 ')).toEqual({ ok: false, error: NOT_UNDERSTOOD });
      expect(parse).not.toHaveBeenCalled();
      expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
      expect(mocks.askModel).not.toHaveBeenCalled();
      parse.mockRestore();
    }
  );

  it('sends and counts nothing when only a name is left', async () => {
    expect(await searchMamAction('Ana Gómez')).toEqual({ ok: false, error: NOT_UNDERSTOOD });
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('uses the parser alone over the limit', async () => {
    mocks.consumeRateLimit.mockResolvedValue({ allowed: false });

    expect(await searchMamAction('terror con submarinos')).toEqual({
      ok: true,
      params: { ...noParams, genre: ['Horror'] },
    });
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('says when nothing was understood', async () => {
    expect(await searchMamAction('algo que me deje pensando')).toEqual({
      ok: false,
      error: NOT_UNDERSTOOD,
    });
  });

  it('logs only the error name when the title check fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.hasMamTitleMatch.mockRejectedValue(new TypeError('terror con submarinos'));

    expect(await searchMamAction('terror con submarinos')).toEqual({
      ok: false,
      error: 'No se pudo buscar. Probá con los filtros.',
    });
    expect(log).toHaveBeenCalledExactlyOnceWith('[mam-search] title check failed:', 'TypeError');
    log.mockRestore();
  });

  it('reads the same movie filters as ¿Qué veo? from the same phrase', async () => {
    mocks.isModelConfigured.mockReturnValue(false);

    for (const { t } of Object.values(PHRASES).flat()) {
      // MAM reads its own words ("que no vi") first, so those phrases differ on purpose.
      if (readMamWords(t, []).text !== t) continue;
      const [mam, queVeo] = [await searchMamAction(t), await searchQueVeoAction(t)];

      expect(mam.ok && mam.params ? catalogRawFilters(mam.params) : null, t).toEqual(
        queVeo.ok ? queVeoRawFilters(queVeo.params as QueVeoParams) : null
      );
    }
  });
});
