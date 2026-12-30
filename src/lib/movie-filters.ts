import type { Prisma } from '@generated/prisma/client';
import { watchCountryName } from '@/lib/watch-countries';

/**
 * Movie filters, the same on ¿Qué veo hoy?, MAM and lists. Values are the ones
 * the URL and the database use. Imported by client components: no Zod here.
 */
export type MovieFilters = {
  /** English TMDB genre names. A movie must have all of them. */
  genres: string[];
  /** Production country codes. Any of them. */
  countries: string[];
  /** First year of each decade ("1990"). Any of them. */
  decades: string[];
  length: MovieLength | null;
  /** Stored TMDB keywords. Any of them. */
  themes: string[];
  /** Director names. Any of them. */
  directors: string[];
  /** Exact release years, both included. */
  yearFrom: number | null;
  yearTo: number | null;
  /** Length in minutes, both included. */
  minMinutes: number | null;
  maxMinutes: number | null;
};

export const NO_MOVIE_FILTERS: MovieFilters = {
  genres: [],
  countries: [],
  decades: [],
  length: null,
  themes: [],
  directors: [],
  yearFrom: null,
  yearTo: null,
  minMinutes: null,
  maxMinutes: null,
};

export const MOVIE_LENGTHS = ['hasta90', 'hasta120', 'mas120'] as const;
export type MovieLength = (typeof MOVIE_LENGTHS)[number];

const LENGTHS: Record<MovieLength, { label: string; runtime: Prisma.IntNullableFilter }> = {
  hasta90: { label: 'Hasta 90 min', runtime: { lte: 90 } },
  hasta120: { label: 'Hasta 2 horas', runtime: { lte: 120 } },
  mas120: { label: 'Más de 2 horas', runtime: { gt: 120 } },
};

export const LENGTH_OPTIONS = MOVIE_LENGTHS.map((value) => ({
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

const byLabel = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label, 'es');

/** Combobox options for stored genres, in Spanish. */
export const genreOptions = (genres: { name: string }[]) =>
  genres
    .flatMap(({ name }) => {
      const label = GENRE_LABELS[name];
      return label ? [{ value: name, label }] : [];
    })
    .toSorted(byLabel);

/**
 * Combobox options for country codes, in Spanish. Call it on the server only: Node
 * and browsers name some countries differently (Hong Kong), which breaks hydration.
 */
export const countryOptions = (codes: string[]) =>
  [...new Set(codes)].map((code) => ({ value: code, label: countryLabel(code) })).toSorted(byLabel);

function clean(values: string[], isKnown: (value: string) => boolean) {
  return [...new Set(values)].filter(isKnown).toSorted();
}

function within(value: number | null, min: number, max: number) {
  return value !== null && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

const year = (value: number | null) => within(value, 1870, 2100);
const minutes = (value: number | null) => within(value, 1, 900);

/** Filters as read from a URL, not yet checked. */
export type RawMovieFilters = Omit<MovieFilters, 'length'> & { length: string | null };

/** The values a URL may name. */
export type KnownFilterValues = {
  countries: string[];
  directors: string[];
  keywords: string[];
};

/** Drops unknown URL values and sorts, so the same set makes the same cache key. */
export function cleanMovieFilters(raw: RawMovieFilters, known: KnownFilterValues): MovieFilters {
  const keywords = new Set(known.keywords);
  const directors = new Set(known.directors);
  return {
    genres: clean(raw.genres, (name) => Object.hasOwn(GENRE_LABELS, name)),
    countries: clean(raw.countries, (code) => known.countries.includes(code)),
    decades: clean(raw.decades, (value) => DECADE_OPTIONS.some((d) => d.value === value)),
    length: MOVIE_LENGTHS.find((value) => value === raw.length) ?? null,
    themes: clean(raw.themes, (keyword) => keywords.has(keyword)),
    directors: clean(raw.directors, (name) => directors.has(name)),
    yearFrom: year(raw.yearFrom),
    yearTo: year(raw.yearTo),
    minMinutes: minutes(raw.minMinutes),
    maxMinutes: minutes(raw.maxMinutes),
  };
}

type Option = { value: string; label: string };

/**
 * Names each active filter, in the order of the chips, with the patch that
 * removes it. Chips and the Ctrl+K row share it, so their words cannot drift.
 */
export function nameMovieFilters(
  filters: MovieFilters,
  names: { countries: Option[]; directorNames: string[]; themes: Option[] }
) {
  type ListKey = 'genres' | 'countries' | 'decades' | 'directors';
  type Named = { id: string; label: string; without: Partial<MovieFilters> };

  const fromList = (key: ListKey, options: Option[]): Named[] =>
    options
      .filter((option) => filters[key].includes(option.value))
      .map((option) => ({
        id: `${key}:${option.value}`,
        label: option.label,
        without: { [key]: filters[key].filter((v) => v !== option.value) },
      }));

  const length = LENGTH_OPTIONS.find((option) => option.value === filters.length);

  // Several stored keywords can share a name.
  const activeThemes = names.themes.filter((theme) => filters.themes.includes(theme.value));
  const themes = [...new Set(activeThemes.map((theme) => theme.label))].map((label): Named => {
    const values = activeThemes.filter((t) => t.label === label).map((t) => t.value);
    return {
      id: `themes:${label}`,
      label,
      without: { themes: filters.themes.filter((v) => !values.includes(v)) },
    };
  });

  const { yearFrom, yearTo, minMinutes, maxMinutes } = filters;
  const single = (
    keys: ('yearFrom' | 'yearTo' | 'minMinutes' | 'maxMinutes')[],
    label: string
  ): Named[] =>
    filters[keys[0]] !== null
      ? [{ id: keys[0], label, without: Object.fromEntries(keys.map((key) => [key, null])) }]
      : [];

  return [
    ...fromList('genres', genreOptions(filters.genres.map((name) => ({ name })))),
    ...fromList('countries', names.countries),
    ...fromList('decades', DECADE_OPTIONS),
    ...(length ? [{ id: 'length', label: length.label, without: { length: null } }] : []),
    ...themes,
    ...fromList(
      'directors',
      names.directorNames.map((name) => ({ value: name, label: name }))
    ),
    ...(yearFrom !== null && yearFrom === yearTo
      ? single(['yearFrom', 'yearTo'], `Año ${yearFrom}`)
      : [...single(['yearFrom'], `Desde ${yearFrom}`), ...single(['yearTo'], `Hasta ${yearTo}`)]),
    ...single(['minMinutes'], `Desde ${minMinutes} min`),
    ...single(['maxMinutes'], `Hasta ${maxMinutes} min`),
  ];
}

/** Each value of a list counts, and so does each single value. */
export function countMovieFilters(filters: RawMovieFilters) {
  return Object.values(filters).reduce<number>(
    (total, value) => total + (Array.isArray(value) ? value.length : value === null ? 0 : 1),
    0
  );
}

export const hasMovieFilters = (filters: MovieFilters) => countMovieFilters(filters) > 0;

/** Narrows a movie query. `{}` without filters. */
export function movieFilterWhere({
  genres,
  countries,
  decades,
  length,
  themes,
  directors,
  yearFrom,
  yearTo,
  minMinutes,
  maxMinutes,
}: MovieFilters): Prisma.MovieWhereInput {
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
  if (directors.length > 0) {
    and.push({ directors: { some: { director: { name: { in: directors } } } } });
  }
  if (yearFrom !== null) and.push({ releaseDate: { gte: new Date(Date.UTC(yearFrom, 0, 1)) } });
  if (yearTo !== null) and.push({ releaseDate: { lt: new Date(Date.UTC(yearTo + 1, 0, 1)) } });
  if (minMinutes !== null) and.push({ runtime: { gte: minMinutes } });
  if (maxMinutes !== null) and.push({ runtime: { lte: maxMinutes } });
  return and.length > 0 ? { AND: and } : {};
}
