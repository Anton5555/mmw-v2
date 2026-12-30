import {
  cleanMovieFilters,
  type KnownFilterValues,
  type MovieFilters,
  type MovieLength,
} from '@/lib/movie-filters';

/** Filters as MAM and lists keep them in the URL: several directors. */
export type CatalogParams = {
  genre: string[];
  country: string[];
  director: string[];
  decada: string[];
  duracion: MovieLength | null;
  tema: string[];
  desde: number | null;
  hasta: number | null;
  minutosMin: number | null;
  minutosMax: number | null;
};

type RawCatalogParams = Omit<CatalogParams, 'duracion'> & { duracion: string | null };

export function catalogParams(filters: MovieFilters): CatalogParams {
  return {
    genre: filters.genres,
    country: filters.countries,
    director: filters.directors,
    decada: filters.decades,
    duracion: filters.length,
    tema: filters.themes,
    desde: filters.yearFrom,
    hasta: filters.yearTo,
    minutosMin: filters.minMinutes,
    minutosMax: filters.maxMinutes,
  };
}

/** The URL values under the filter names, unchecked. */
export function catalogRawFilters<Length extends string | null>(
  params: Omit<CatalogParams, 'duracion'> & { duracion: Length }
) {
  return {
    genres: params.genre,
    // Old links may carry lower-case codes.
    countries: params.country.map((code) => code.toUpperCase()),
    decades: params.decada,
    length: params.duracion,
    themes: params.tema,
    directors: params.director,
    yearFrom: params.desde,
    yearTo: params.hasta,
    minMinutes: params.minutosMin,
    maxMinutes: params.minutosMax,
  };
}

export function cleanCatalogFilters(
  raw: RawCatalogParams,
  known: KnownFilterValues
): MovieFilters {
  return cleanMovieFilters(catalogRawFilters(raw), known);
}
