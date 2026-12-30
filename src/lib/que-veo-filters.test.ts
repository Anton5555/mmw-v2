import { describe, expect, it } from 'vitest';
import { countryLabel, DECADE_OPTIONS, GENRE_LABELS, movieFilterWhere } from './movie-filters';
import { cleanQueVeoFilters } from './que-veo-filters';

const raw = {
  genero: [],
  pais: [],
  decada: [],
  duracion: null,
  tema: [],
  director: null,
  desde: null,
  hasta: null,
  minutosMin: null,
  minutosMax: null,
};

const known = (some: Partial<Parameters<typeof cleanQueVeoFilters>[1]> = {}) => ({
  countries: [],
  directors: [],
  keywords: [],
  ...some,
});

/** Every TMDB movie genre name, as stored in `Genre`. */
const TMDB_GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama',
  'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance',
  'Science Fiction', 'TV Movie', 'Thriller', 'War', 'Western',
];

describe('cleanQueVeoFilters', () => {
  it('drops unknown values, removes duplicates and sorts', () => {
    expect(
      cleanQueVeoFilters(
        {
          ...raw,
          genero: ['Romance', 'Nope', 'Comedy', 'Romance', 'toString'],
          pais: ['US', 'ZZ', 'AR', 'argentina'],
          decada: ['1990', '1995', 'x', '1980'],
          duracion: 'hasta90',
        },
        known({ countries: ['AR', 'US'] })
      )
    ).toEqual({
      genres: ['Comedy', 'Romance'],
      countries: ['AR', 'US'],
      decades: ['1980', '1990'],
      length: 'hasta90',
      themes: [],
      directors: [],
      yearFrom: null,
      yearTo: null,
      minMinutes: null,
      maxMinutes: null,
    });
  });

  it('keeps stored keywords and directors, and sensible years and minutes', () => {
    const filters = cleanQueVeoFilters(
      {
        ...raw,
        tema: ['heist', 'nope', 'heist'],
        director: 'Jane Doe',
        desde: 1995,
        hasta: 99999,
        minutosMin: 0,
        minutosMax: 100,
      },
      known({ directors: ['Jane Doe'], keywords: ['heist'] })
    );

    expect(filters).toMatchObject({
      themes: ['heist'],
      directors: ['Jane Doe'],
      yearFrom: 1995,
      yearTo: null,
      minMinutes: null,
      maxMinutes: 100,
    });
    expect(cleanQueVeoFilters({ ...raw, director: 'Nobody' }, known()).directors).toEqual([]);
  });

  it('drops an unknown length', () => {
    expect(cleanQueVeoFilters({ ...raw, duracion: 'eterna' }, known()).length).toBeNull();
  });
});

describe('labels', () => {
  it('every genre has a Spanish label', () => {
    expect(Object.keys(GENRE_LABELS).toSorted()).toEqual(TMDB_GENRES.toSorted());
  });

  it('names countries in Spanish, including the ones that no longer exist', () => {
    expect(countryLabel('DE')).toBe('Alemania');
    expect(countryLabel('SU')).toBe('Unión Soviética');
    expect(countryLabel('YU')).toBe('Yugoslavia');
    expect(countryLabel('XC')).toBe('Checoslovaquia');
    expect(countryLabel('AN')).toBe('Antillas Neerlandesas');
  });

  it('offers decades from the 1900s on, newest first', () => {
    expect(DECADE_OPTIONS.at(-1)?.value).toBe('1900');
    expect(DECADE_OPTIONS.map((d) => d.value)).toContain('2020');
  });
});

describe('movieFilterWhere', () => {
  it('a decade runs from 1 January of its first year to 31 December of its last (UTC)', () => {
    const where = movieFilterWhere(cleanQueVeoFilters({ ...raw, decada: ['1990'] }, known()));

    expect(where).toEqual({
      AND: [
        {
          OR: [
            {
              releaseDate: {
                gte: new Date('1990-01-01T00:00:00.000Z'),
                lt: new Date('2000-01-01T00:00:00.000Z'),
              },
            },
          ],
        },
      ],
    });
  });

  it('is empty without filters', () => {
    expect(movieFilterWhere(cleanQueVeoFilters(raw, known()))).toEqual({});
  });
});
