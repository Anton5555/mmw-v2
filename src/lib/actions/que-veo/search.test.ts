import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  consumeRateLimit: vi.fn(),
  isModelConfigured: vi.fn(),
  askModel: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/rate-limit', () => ({ consumeRateLimit: mocks.consumeRateLimit }));
vi.mock('@/lib/movie-text-search/model', () => ({
  isModelConfigured: mocks.isModelConfigured,
  askModel: mocks.askModel,
}));
vi.mock('@/lib/api/movies', () => ({
  getDirectorNamesByFilms: vi.fn(async () => ['Alfred Hitchcock']),
  getMovieCountryCodes: vi.fn(async () => ['AR']),
  getMovieKeywords: vi.fn(async () => []),
}));

vi.mock('@/lib/api/mam', () => ({ getMamParticipants: vi.fn(async () => []) }));

vi.mock('@/lib/api/member-names', () => ({ getMemberNames: vi.fn(async () => []) }));

import { searchQueVeoAction } from './search';

const NOT_UNDERSTOOD = 'No entendimos la búsqueda. Probá con los filtros.';

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.consumeRateLimit.mockResolvedValue({ allowed: true });
  mocks.isModelConfigured.mockReturnValue(true);
  mocks.askModel.mockResolvedValue(null);
});

describe('searchQueVeoAction', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(await searchQueVeoAction('terror')).toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it.each([
    ['', 'Escribí qué querés ver.'],
    ['   ', 'Escribí qué querés ver.'],
    [`terror ${'a'.repeat(200)}`, 'Escribí hasta 200 caracteres.'],
    [7 as unknown as string, 'Los datos enviados no son válidos'],
  ])('rejects invalid text without logging it (%#)', async (text, error) => {
    const log = vi.spyOn(console, 'error');

    expect(await searchQueVeoAction(text)).toEqual({ ok: false, error });
    expect(log).not.toHaveBeenCalled();
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('returns the filters as URL values', async () => {
    expect(await searchQueVeoAction('terror argentino')).toEqual({
      ok: true,
      params: {
        genero: ['Horror'],
        pais: ['AR'],
        decada: [],
        duracion: null,
        tema: [],
        director: null,
        desde: null,
        hasta: null,
        minutosMin: null,
        minutosMax: null,
      },
      href: '/que-veo?disponible=pais&genero=Horror&pais=AR',
    });
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
  });

  it('counts 20 a day per member, only when the model is called', async () => {
    await searchQueVeoAction('terror con submarinos');

    expect(mocks.consumeRateLimit).toHaveBeenCalledExactlyOnceWith('que-veo-search:u1', {
      windowMs: 24 * 60 * 60_000,
      max: 20,
    });
    expect(mocks.askModel).toHaveBeenCalledOnce();
  });

  it('uses the parser alone at the limit', async () => {
    mocks.consumeRateLimit.mockResolvedValue({ allowed: false });

    expect(await searchQueVeoAction('terror con submarinos')).toMatchObject({
      ok: true,
      params: { genero: ['Horror'] },
    });
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('uses the parser alone when the limit cannot be checked, without logging the text', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.consumeRateLimit.mockRejectedValue(new TypeError('terror con submarinos'));

    expect(await searchQueVeoAction('terror con submarinos')).toMatchObject({
      ok: true,
      params: { genero: ['Horror'] },
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      '[que-veo-search] rate limit failed:',
      'TypeError'
    );
    expect(mocks.askModel).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('uses the parser alone without a key, and counts nothing', async () => {
    mocks.isModelConfigured.mockReturnValue(false);

    expect(await searchQueVeoAction('terror con submarinos')).toMatchObject({ ok: true });
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
  });

  it('says when nothing was understood', async () => {
    expect(await searchQueVeoAction('algo que me deje pensando')).toEqual({
      ok: false,
      error: NOT_UNDERSTOOD,
    });
  });
});
