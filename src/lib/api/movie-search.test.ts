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
  titleSearchWhere,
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

describe('titleSearchWhere', () => {
  const imdbFilter = (id: string) => ({
    imdbId: { contains: id, mode: 'insensitive' },
  });
  const titleFilter = (text: string) => ({
    OR: [
      { title: { contains: text, mode: 'insensitive' } },
      { originalTitle: { contains: text, mode: 'insensitive' } },
    ],
  });

  it('matches the IMDb id for a full or partial id', () => {
    expect(titleSearchWhere('tt0068646')).toEqual(imdbFilter('tt0068646'));
    expect(titleSearchWhere('tt00686')).toEqual(imdbFilter('tt00686'));
  });

  it('accepts uppercase and surrounding spaces', () => {
    expect(titleSearchWhere('  TT0068646 ')).toEqual(imdbFilter('TT0068646'));
  });

  it('searches titles for any other text, unchanged', () => {
    for (const text of ['El padrino ', '1917', 'tt']) {
      expect(titleSearchWhere(text)).toEqual(titleFilter(text));
    }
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
