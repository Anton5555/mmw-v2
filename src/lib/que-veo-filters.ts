import {
  cleanMovieFilters,
  type KnownFilterValues,
  type MovieFilters,
  type MovieLength,
} from '@/lib/movie-filters';

/** Filters as ¿Qué veo hoy? keeps them in the URL: one director. */
export type QueVeoParams = {
  genero: string[];
  pais: string[];
  decada: string[];
  duracion: MovieLength | null;
  tema: string[];
  director: string | null;
  desde: number | null;
  hasta: number | null;
  minutosMin: number | null;
  minutosMax: number | null;
};

type RawQueVeoParams = Omit<QueVeoParams, 'duracion'> & { duracion: string | null };

export function queVeoParams(filters: MovieFilters): QueVeoParams {
  return {
    genero: filters.genres,
    pais: filters.countries,
    decada: filters.decades,
    duracion: filters.length,
    tema: filters.themes,
    director: filters.directors[0] ?? null,
    desde: filters.yearFrom,
    hasta: filters.yearTo,
    minutosMin: filters.minMinutes,
    minutosMax: filters.maxMinutes,
  };
}

/** The URL values under the filter names, unchecked. */
export function queVeoRawFilters<Length extends string | null>(
  params: Omit<QueVeoParams, 'duracion'> & { duracion: Length }
) {
  return {
    genres: params.genero,
    countries: params.pais,
    decades: params.decada,
    length: params.duracion,
    themes: params.tema,
    directors: params.director ? [params.director] : [],
    yearFrom: params.desde,
    yearTo: params.hasta,
    minMinutes: params.minutosMin,
    maxMinutes: params.minutosMax,
  };
}

export function cleanQueVeoFilters(raw: RawQueVeoParams, known: KnownFilterValues): MovieFilters {
  return cleanMovieFilters(queVeoRawFilters(raw), known);
}
