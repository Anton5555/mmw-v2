import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  searchMovies: vi.fn(),
  consumeRateLimit: vi.fn(),
  isModelConfigured: vi.fn(),
  askModel: vi.fn(),
  directors: vi.fn(),
  participants: vi.fn(),
  memberNames: vi.fn(),
  after: vi.fn(),
}));

vi.mock('next/server', () => ({ after: mocks.after }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('@/lib/api/movie-search', () => ({
  searchMovies: mocks.searchMovies,
}));
vi.mock('@/lib/rate-limit', () => ({ consumeRateLimit: mocks.consumeRateLimit }));
vi.mock('@/lib/movie-text-search/model', () => ({
  isModelConfigured: mocks.isModelConfigured,
  askModel: mocks.askModel,
}));
vi.mock('@/lib/api/movies', () => ({
  getDirectorNamesByFilms: mocks.directors,
  getMovieCountryCodes: vi.fn(async () => ['AR', 'KR']),
  getMovieKeywords: vi.fn(async () => ['heist']),
}));
vi.mock('@/lib/api/mam', () => ({ getMamParticipants: mocks.participants }));
vi.mock('@/lib/api/member-names', () => ({ getMemberNames: mocks.memberNames }));

import { PHRASE_DIRECTORS, PHRASES } from '@/lib/movie-text-search/phrases.fixture';
import { searchMoviesAction } from './search-movies';

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.searchMovies.mockResolvedValue([]);
  mocks.consumeRateLimit.mockResolvedValue({ allowed: true });
  mocks.isModelConfigured.mockReturnValue(true);
  mocks.directors.mockResolvedValue(PHRASE_DIRECTORS);
});

const movie = { id: 1, title: 'Nenes malditos', originalTitle: 'Village of the Damned' };

const rowOf = async (text: string) => {
  const res = await searchMoviesAction(text);
  return res.ok ? res.row : 'failed';
};

describe('searchMoviesAction', () => {
  it('returns ok: false when unauthenticated, without searching', async () => {
    mocks.getSession.mockResolvedValue(null);

    const res = await searchMoviesAction('heat');

    expect(res.ok).toBe(false);
    expect(mocks.searchMovies).not.toHaveBeenCalled();
  });

  it('returns empty results for a 1-character query without hitting the DB', async () => {
    expect(await searchMoviesAction(' h ')).toEqual({ ok: true, results: [], row: null });
    expect(mocks.searchMovies).not.toHaveBeenCalled();
  });

  it('typing never calls the model or counts a search, whatever the text', async () => {
    for (const { t } of Object.values(PHRASES).flat()) await searchMoviesAction(t);

    expect(mocks.searchMovies).toHaveBeenCalled();
    expect(mocks.askModel).not.toHaveBeenCalled();
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.memberNames).not.toHaveBeenCalled();
    expect(mocks.participants).not.toHaveBeenCalled();
  });

  it('links a certain phrase to its filters, with all services, under unchanged titles', async () => {
    mocks.searchMovies.mockResolvedValue([movie]);

    expect(await searchMoviesAction('thriller coreano')).toEqual({
      ok: true,
      results: [movie],
      row: {
        kind: 'filters',
        href: '/que-veo?disponible=pais&genero=Thriller&pais=KR',
        labels: ['Suspenso', 'Corea del Sur'],
      },
    });
  });

  it('offers to ask only without titles and without a certain reading', async () => {
    expect(await rowOf('nenes malditos')).toEqual({ kind: 'ask', privacyNote: true });

    mocks.isModelConfigured.mockReturnValue(false);
    expect(await rowOf('nenes malditos')).toEqual({ kind: 'ask', privacyNote: false });

    mocks.searchMovies.mockResolvedValue([movie]);
    expect(await searchMoviesAction('nenes malditos')).toEqual({
      ok: true,
      results: [movie],
      row: null,
    });
  });

  it('gives no row to one short word or an IMDb ID', async () => {
    expect(await rowOf('xyz')).toBeNull();
    expect(await rowOf('tt0133093')).toBeNull();
  });

  it('still returns the titles, without a row, when a parser list fails', async () => {
    mocks.directors.mockRejectedValue(new TypeError('secret text'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.searchMovies.mockResolvedValue([movie]);

    expect(await searchMoviesAction('thriller coreano')).toEqual({
      ok: true,
      results: [movie],
      row: null,
    });
    mocks.searchMovies.mockResolvedValue([]);
    expect(await rowOf('nenes malditos')).toBeNull();
    expect(log).toHaveBeenCalledWith('[palette-search] filters failed:', 'TypeError');
    log.mockRestore();
  });

  it.each([
    ['scorsese', 'Scorned'],
    // Nothing is left of another alphabet once normalized: that is no match.
    ['\u6771\u4eac\u7269\u8a9e', 'Tokyo Story'],
  ])('offers to ask when the titles only look like %s', async (text, title) => {
    mocks.searchMovies.mockResolvedValue([{ id: 1, title, originalTitle: title }]);

    expect(await rowOf(text)).toEqual({ kind: 'ask', privacyNote: true });
  });

  it.each([
    ['cienaga', 'The Swamp', 'La ci\u00e9naga'],
    ['SPIDER MAN', 'Spider-Man', 'Spider-Man'],
  ])('does not offer to ask when a title has %s', async (text, title, originalTitle) => {
    mocks.searchMovies.mockResolvedValue([{ id: 1, title, originalTitle }]);

    expect(await rowOf(text)).toBeNull();
  });

  it('takes a text as long as the box of ¿Qué veo? takes', async () => {
    const text = `nenes malditos ${'a'.repeat(185)}`;

    expect(await rowOf(text)).toEqual({ kind: 'ask', privacyNote: true });
    expect(mocks.searchMovies).toHaveBeenCalledWith(text);
    expect(await searchMoviesAction(`${text}a`)).toEqual({ ok: true, results: [], row: null });
  });

  describe('a slow parser list', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      mocks.searchMovies.mockResolvedValue([movie]);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const answerAfter = async (ms: number) => {
      let answer: unknown;
      void searchMoviesAction('thriller coreano').then((res) => {
        answer = res;
      });
      await vi.advanceTimersByTimeAsync(ms);
      return answer;
    };
    const titlesOnly = { ok: true, results: [movie], row: null };

    it('does not hold the titles', async () => {
      mocks.directors.mockReturnValue(new Promise(() => {}));

      expect(await answerAfter(150)).toEqual(titlesOnly);
      expect(vi.getTimerCount()).toBe(0);
      // The lists finish loading after the answer.
      expect(mocks.after).toHaveBeenCalledTimes(1);
    });

    it('can fail after the answer', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      mocks.directors.mockReturnValue(
        new Promise((_resolve, reject) => setTimeout(() => reject(new TypeError('late')), 1000))
      );

      expect(await answerAfter(150)).toEqual(titlesOnly);
      await vi.advanceTimersByTimeAsync(1000);
      expect(log).toHaveBeenCalledWith('[palette-search] filters failed:', 'TypeError');
      log.mockRestore();
    });

    it('still gives the row in time, and leaves no timer', async () => {
      expect(await answerAfter(0)).toMatchObject({ row: { kind: 'filters' } });
      expect(vi.getTimerCount()).toBe(0);
      expect(mocks.after).not.toHaveBeenCalled();
    });
  });
});
