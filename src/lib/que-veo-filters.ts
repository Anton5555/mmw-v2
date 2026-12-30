import type { Prisma } from '@generated/prisma/client';
import { watchCountryName } from '@/lib/watch-countries';

/** ¿Qué veo hoy? filters. Values are the ones the URL and the database use. */
export type QueVeoFilters = {
  /** English TMDB genre names. A movie must have all of them. */
  genres: string[];
  /** Production country codes. Any of them. */
  countries: string[];
  /** First year of each decade ("1990"). Any of them. */
  decades: string[];
  length: QueVeoLength | null;
};

export const NO_QUE_VEO_FILTERS: QueVeoFilters = {
  genres: [],
  countries: [],
  decades: [],
  length: null,
};

export const QUE_VEO_LENGTHS = ['hasta90', 'hasta120', 'mas120'] as const;
type QueVeoLength = (typeof QUE_VEO_LENGTHS)[number];

const LENGTHS: Record<QueVeoLength, { label: string; runtime: Prisma.IntNullableFilter }> = {
  hasta90: { label: 'Hasta 90 min', runtime: { lte: 90 } },
  hasta120: { label: 'Hasta 2 horas', runtime: { lte: 120 } },
  mas120: { label: 'Más de 2 horas', runtime: { gt: 120 } },
};

export const LENGTH_OPTIONS = QUE_VEO_LENGTHS.map((value) => ({
  value,
  label: LENGTHS[value].label,
}));

/** Every TMDB movie genre, by the English name stored in `Genre`. */
export const GENRE_LABELS: Record<string, string> = {
  Action: 'Acción',
  Adventure: 'Aventura',
  Animation: 'Animación',
  Comedy: 'Comedia',
  Crime: 'Policial',
  Documentary: 'Documental',
  Drama: 'Drama',
  Family: 'Familiar',
  Fantasy: 'Fantasía',
  History: 'Historia',
  Horror: 'Terror',
  Music: 'Música',
  Mystery: 'Misterio',
  Romance: 'Romance',
  'Science Fiction': 'Ciencia ficción',
  'TV Movie': 'Película de TV',
  Thriller: 'Suspenso',
  War: 'Bélica',
  Western: 'Western',
};

/** Countries that no longer exist: `Intl` names their successor, or nothing. */
const HISTORIC_COUNTRIES: Record<string, string> = {
  AN: 'Antillas Neerlandesas',
  CS: 'Serbia y Montenegro',
  SU: 'Unión Soviética',
  XC: 'Checoslovaquia',
  XG: 'Alemania Oriental',
  YU: 'Yugoslavia',
};

export const countryLabel = (code: string) =>
  HISTORIC_COUNTRIES[code] ?? watchCountryName(code);

const FIRST_DECADE = 1900;

/** Newest first. */
export const DECADE_OPTIONS = Array.from(
  { length: Math.floor((new Date().getUTCFullYear() - FIRST_DECADE) / 10) + 1 },
  (_, i) => {
    const year = String(FIRST_DECADE + i * 10);
    return { value: year, label: `Años ${year}` };
  }
).toReversed();

function clean(values: string[], isKnown: (value: string) => boolean) {
  return [...new Set(values)].filter(isKnown).toSorted();
}

/** Drops unknown URL values and sorts, so the same set makes the same cache key. */
export function cleanQueVeoFilters(
  raw: { genero: string[]; pais: string[]; decada: string[]; duracion: string | null },
  knownCountries: string[]
): QueVeoFilters {
  return {
    genres: clean(raw.genero, (name) => Object.hasOwn(GENRE_LABELS, name)),
    countries: clean(raw.pais, (code) => knownCountries.includes(code)),
    decades: clean(raw.decada, (year) => DECADE_OPTIONS.some((d) => d.value === year)),
    length: QUE_VEO_LENGTHS.find((value) => value === raw.duracion) ?? null,
  };
}

/** Narrows a movie query. `{}` without filters. */
export function queVeoFilterWhere({
  genres,
  countries,
  decades,
  length,
}: QueVeoFilters): Prisma.MovieWhereInput {
  const and: Prisma.MovieWhereInput[] = genres.map((name) => ({
    genres: { some: { genre: { name } } },
  }));
  if (countries.length > 0) {
    and.push({ countries: { some: { country: { code: { in: countries } } } } });
  }
  if (decades.length > 0) {
    // Release dates are stored as UTC midnight.
    and.push({
      OR: decades.map((year) => ({
        releaseDate: {
          gte: new Date(Date.UTC(Number(year), 0, 1)),
          lt: new Date(Date.UTC(Number(year) + 10, 0, 1)),
        },
      })),
    });
  }
  if (length) and.push({ runtime: LENGTHS[length].runtime });
  return and.length > 0 ? { AND: and } : {};
}
