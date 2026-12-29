import { describe, expect, it } from 'vitest';
import {
  cleanQueVeoFilters,
  countryLabel,
  DECADE_OPTIONS,
  GENRE_LABELS,
  queVeoFilterWhere,
} from './que-veo-filters';

const raw = { genero: [], pais: [], decada: [], duracion: null };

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
          genero: ['Romance', 'Nope', 'Comedy', 'Romance', 'toString'],
          pais: ['US', 'ZZ', 'AR', 'argentina'],
          decada: ['1990', '1995', 'x', '1980'],
          duracion: 'hasta90',
        },
        ['AR', 'US']
      )
    ).toEqual({
      genres: ['Comedy', 'Romance'],
      countries: ['AR', 'US'],
      decades: ['1980', '1990'],
      length: 'hasta90',
    });
  });

  it('drops an unknown length', () => {
    expect(cleanQueVeoFilters({ ...raw, duracion: 'eterna' }, []).length).toBeNull();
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

describe('queVeoFilterWhere', () => {
  it('a decade runs from 1 January of its first year to 31 December of its last (UTC)', () => {
    const where = queVeoFilterWhere(cleanQueVeoFilters({ ...raw, decada: ['1990'] }, []));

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
    expect(queVeoFilterWhere(cleanQueVeoFilters(raw, []))).toEqual({});
  });
});
