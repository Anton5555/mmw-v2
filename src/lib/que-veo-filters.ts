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
  /** Stored TMDB keywords. Any of them. */
  themes: string[];
  director: string | null;
  /** Exact release years, both included. */
  yearFrom: number | null;
  yearTo: number | null;
  /** Length in minutes, both included. */
  minMinutes: number | null;
  maxMinutes: number | null;
};

export const NO_QUE_VEO_FILTERS: QueVeoFilters = {
  genres: [],
  countries: [],
  decades: [],
  length: null,
  themes: [],
  director: null,
  yearFrom: null,
  yearTo: null,
  minMinutes: null,
  maxMinutes: null,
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

function within(value: number | null, min: number, max: number) {
  return value !== null && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

const year = (value: number | null) => within(value, 1870, 2100);
const minutes = (value: number | null) => within(value, 1, 900);

/** Filters as ¿Qué veo hoy? keeps them in the URL. */
export type QueVeoParams = {
  genero: string[];
  pais: string[];
  decada: string[];
  duracion: QueVeoLength | null;
  tema: string[];
  director: string | null;
  desde: number | null;
  hasta: number | null;
  minutosMin: number | null;
  minutosMax: number | null;
};

export function queVeoParams(filters: QueVeoFilters): QueVeoParams {
  return {
    genero: filters.genres,
    pais: filters.countries,
    decada: filters.decades,
    duracion: filters.length,
    tema: filters.themes,
    director: filters.director,
    desde: filters.yearFrom,
    hasta: filters.yearTo,
    minutosMin: filters.minMinutes,
    minutosMax: filters.maxMinutes,
  };
}

export function hasQueVeoFilters(filters: QueVeoFilters) {
  return Object.values(filters).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== null
  );
}

/** Drops unknown URL values and sorts, so the same set makes the same cache key. */
export function cleanQueVeoFilters(
  raw: Omit<QueVeoParams, 'duracion'> & { duracion: string | null },
  known: { countries: string[]; directors: string[]; keywords: string[] }
): QueVeoFilters {
  const keywords = new Set(known.keywords);
  return {
    genres: clean(raw.genero, (name) => Object.hasOwn(GENRE_LABELS, name)),
    countries: clean(raw.pais, (code) => known.countries.includes(code)),
    decades: clean(raw.decada, (value) => DECADE_OPTIONS.some((d) => d.value === value)),
    length: QUE_VEO_LENGTHS.find((value) => value === raw.duracion) ?? null,
    themes: clean(raw.tema, (keyword) => keywords.has(keyword)),
    director: raw.director && known.directors.includes(raw.director) ? raw.director : null,
    yearFrom: year(raw.desde),
    yearTo: year(raw.hasta),
    minMinutes: minutes(raw.minutosMin),
    maxMinutes: minutes(raw.minutosMax),
  };
}

/** Narrows a movie query. `{}` without filters. */
export function queVeoFilterWhere({
  genres,
  countries,
  decades,
  length,
  themes,
  director,
  yearFrom,
  yearTo,
  minMinutes,
  maxMinutes,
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
      OR: decades.map((value) => ({
        releaseDate: {
          gte: new Date(Date.UTC(Number(value), 0, 1)),
          lt: new Date(Date.UTC(Number(value) + 10, 0, 1)),
        },
      })),
    });
  }
  if (length) and.push({ runtime: LENGTHS[length].runtime });
  if (themes.length > 0) and.push({ keywords: { hasSome: themes } });
  if (director) and.push({ directors: { some: { director: { name: director } } } });
  if (yearFrom !== null) and.push({ releaseDate: { gte: new Date(Date.UTC(yearFrom, 0, 1)) } });
  if (yearTo !== null) and.push({ releaseDate: { lt: new Date(Date.UTC(yearTo + 1, 0, 1)) } });
  if (minMinutes !== null) and.push({ runtime: { gte: minMinutes } });
  if (maxMinutes !== null) and.push({ runtime: { lte: maxMinutes } });
  return and.length > 0 ? { AND: and } : {};
}
