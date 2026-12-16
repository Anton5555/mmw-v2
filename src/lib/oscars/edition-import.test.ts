import { describe, expect, it } from 'vitest';
import {
  argentinaLocalToUtc,
  parseEditionJson,
  slugify,
  utcToArgentinaLocal,
} from './edition-import';

const sample = JSON.stringify({
  oscars_year: 2027,
  categories: [
    {
      category: 'Best Picture',
      nominees: [
        { nominee: 'Film A', imdb_id: 'tt0000001' },
        { nominee: 'Film B', imdb_id: 'tt0000002' },
      ],
    },
    {
      category: 'Writing (Original Screenplay)',
      nominees: [
        {
          nominee: 'Ana Pérez',
          imdb_person_id: 'nm0000001',
          imdb_title_id: 'tt0000003',
          film: 'Film C',
        },
        {
          nominee: 'Song X',
          imdb_id: 'tt0000009',
          film: 'Film D',
          film_imdb_id: 'tt0000004',
        },
      ],
    },
  ],
});

describe('slugify', () => {
  it('matches the seed scripts', () => {
    expect(slugify('Best Picture')).toBe('best-picture');
    expect(slugify('Writing (Original Screenplay)')).toBe('writing-original-screenplay');
    expect(slugify('Music (Original Score)')).toBe('music-original-score');
  });
});

describe('parseEditionJson', () => {
  it('keeps JSON order (1-based) and builds slugs', () => {
    const result = parseEditionJson(sample, 2027);
    if (!result.ok) throw new Error(result.error);
    expect(result.categories.map((c) => [c.order, c.slug, c.name])).toEqual([
      [1, 'best-picture', 'Best Picture'],
      [2, 'writing-original-screenplay', 'Writing (Original Screenplay)'],
    ]);
  });

  it('maps nominee ids like the seed scripts', () => {
    const result = parseEditionJson(sample, 2027);
    if (!result.ok) throw new Error(result.error);
    const [film] = result.categories[0].nominees;
    expect(film).toMatchObject({
      name: 'Film A',
      imdbId: 'tt0000001',
      filmImdbId: null,
      movieImdbId: 'tt0000001',
      filmTitle: null,
    });
    const [person, withFilmId] = result.categories[1].nominees;
    expect(person).toMatchObject({
      imdbId: 'nm0000001',
      filmImdbId: 'tt0000003',
      movieImdbId: 'tt0000003',
      filmTitle: 'Film C',
    });
    // imdb_id wins for the movie; the film id is kept as filmImdbId.
    expect(withFilmId).toMatchObject({
      imdbId: 'tt0000009',
      filmImdbId: 'tt0000004',
      movieImdbId: 'tt0000009',
    });
  });

  it('returns Spanish errors instead of throwing', () => {
    for (const bad of ['', 'no es json', '[]', '{}', '{"categories":[]}']) {
      const result = parseEditionJson(bad, 2027);
      expect(result).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    }
  });

  it('rejects malformed ids, empty categories and duplicate slugs', () => {
    const wrap = (categories: unknown[]) => JSON.stringify({ categories });
    expect(
      parseEditionJson(
        wrap([{ category: 'A', nominees: [{ nominee: 'x', imdb_id: 'abc' }] }]),
        2027
      ).ok
    ).toBe(false);
    expect(parseEditionJson(wrap([{ category: 'A', nominees: [] }]), 2027).ok).toBe(false);
    expect(
      parseEditionJson(
        wrap([
          { category: 'Best Picture', nominees: [{ nominee: 'x' }] },
          { category: 'best  picture', nominees: [{ nominee: 'y' }] },
        ]),
        2027
      ).ok
    ).toBe(false);
  });

  it('rejects a JSON year that differs from the chosen year', () => {
    const result = parseEditionJson(sample, 2028);
    expect(result.ok).toBe(false);
  });
});

describe('Argentina time', () => {
  it('converts local Argentina time (UTC-3) to UTC', () => {
    expect(argentinaLocalToUtc('2027-03-15T22:00')?.toISOString()).toBe('2027-03-16T01:00:00.000Z');
  });

  it('returns null for empty or invalid input', () => {
    expect(argentinaLocalToUtc('')).toBeNull();
    expect(argentinaLocalToUtc('mañana')).toBeNull();
    expect(argentinaLocalToUtc('2027-13-45T99:00')).toBeNull();
  });

  it('round-trips', () => {
    const date = argentinaLocalToUtc('2027-03-15T22:00')!;
    expect(utcToArgentinaLocal(date)).toBe('2027-03-15T22:00');
  });
});
