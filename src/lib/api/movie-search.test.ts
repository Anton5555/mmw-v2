import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ $queryRaw: vi.fn() }));
vi.mock('@/lib/db', () => ({
  prisma: {
    $queryRaw: mocks.$queryRaw,
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({ $queryRaw: mocks.$queryRaw }),
  },
}));

import {
  isImdbIdQuery,
  normalizeSearchQuery,
  searchMovies,
} from './movie-search';

beforeEach(() => {
  mocks.$queryRaw.mockResolvedValue([]);
});

describe('normalizeSearchQuery', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeSearchQuery('  la   ciénaga \n')).toBe('la ciénaga');
  });

  it('caps the length at 100 characters', () => {
    expect(normalizeSearchQuery('a'.repeat(250))).toHaveLength(100);
  });

  it('escapes the ILIKE wildcards and the escape character', () => {
    expect(normalizeSearchQuery('100%_\\')).toBe('100\\%\\_\\\\');
  });
});

describe('isImdbIdQuery', () => {
  it('accepts tt + 7 or 8 digits only', () => {
    expect(isImdbIdQuery('tt0113277')).toBe(true);
    expect(isImdbIdQuery('tt12345678')).toBe(true);
    expect(isImdbIdQuery('tt123')).toBe(false);
    expect(isImdbIdQuery('heat')).toBe(false);
  });
});

describe('searchMovies', () => {
  it('searchMovies never returns IMDB LTA fields', async () => {
    mocks.$queryRaw.mockResolvedValue([
      {
        id: 1,
        title: 'Heat',
        originalTitle: 'Heat',
        originalLanguage: 'en',
        year: 1995,
        posterUrl: 'p',
        mamRank: null,
        inPublishedList: false,
      },
    ]);

    const results = await searchMovies('heat');
    expect(Object.keys(results[0]).sort()).toEqual(
      [
        'id',
        'inPublishedList',
        'mamRank',
        'originalLanguage',
        'originalTitle',
        'posterUrl',
        'title',
        'year',
      ].sort()
    );

    const [strings] = mocks.$queryRaw.mock.calls.at(-1) as [string[]];
    const sql = strings.join('?');
    expect(sql).not.toMatch(/imdblta|rating|skip|nomination|batch|trivia/i);
    // The selected columns are exactly the ones in the result type.
    const selectList = sql.slice(sql.indexOf('SELECT'), sql.indexOf('FROM "Movie"'));
    for (const column of [
      'm.id',
      'm.title',
      'm."originalTitle"',
      'm."originalLanguage"',
      '"year"',
      'm."posterUrl"',
      'm."mamRank"',
      '"inPublishedList"',
    ]) {
      expect(selectList).toContain(column);
    }
  });

  it('does not query for a query shorter than 2 characters', async () => {
    expect(await searchMovies(' a ')).toEqual([]);
    expect(mocks.$queryRaw).not.toHaveBeenCalled();
  });
});
