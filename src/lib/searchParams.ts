import {
  parseAsInteger,
  parseAsString,
  parseAsArrayOf,
  parseAsBoolean,
  parseAsStringLiteral,
  createLoader,
  createSerializer,
} from 'nuqs/server';
import { MOVIE_LENGTHS } from '@/lib/movie-filters';

export const eventsSearchParams = {
  month: parseAsInteger.withDefault(new Date().getMonth() + 1),
  year: parseAsInteger.withDefault(new Date().getFullYear()),
};

export const loadEventsSearchParams = createLoader(eventsSearchParams);

// Filters every movie page has besides genre, country and director, whose names differ
const extraFilterSearchParams = {
  decada: parseAsArrayOf(parseAsString).withDefault([]), // first year of the decade
  duracion: parseAsStringLiteral(MOVIE_LENGTHS),
  tema: parseAsArrayOf(parseAsString).withDefault([]), // TMDB keywords
  desde: parseAsInteger, // exact release years
  hasta: parseAsInteger,
  minutosMin: parseAsInteger,
  minutosMax: parseAsInteger,
};

// The movie filters of MAM and lists
const catalogFilterSearchParams = {
  genre: parseAsArrayOf(parseAsString).withDefault([]), // array of genre names
  director: parseAsArrayOf(parseAsString).withDefault([]), // array of director names
  country: parseAsArrayOf(parseAsString).withDefault([]), // array of country codes
  ...extraFilterSearchParams,
};

// MAM movie search parameters - simplified to match v0 design
export const mamMoviesSearchParams = {
  title: parseAsString.withDefault(''),
  imdb: parseAsString.withDefault(''),
  participants: parseAsArrayOf(parseAsString).withDefault([]), // array of participant slugs
  ...catalogFilterSearchParams,
  disponible: parseAsStringLiteral(['pais', 'servicios'] as const), // streaming availability, no default
  page: parseAsInteger.withDefault(1),
  limit: parseAsInteger.withDefault(30),
  ocultarVistas: parseAsBoolean.withDefault(false), // hide the movies the member saw
};

export const loadMamMoviesSearchParams = createLoader(mamMoviesSearchParams);
/** Builds MAM links that keep the filters. */
export const serializeMam = createSerializer(mamMoviesSearchParams);

// List page: title, movie filters and the seen switch
export const listMoviesSearchParams = {
  title: parseAsString.withDefault(''),
  ...catalogFilterSearchParams,
  ocultarVistas: parseAsBoolean.withDefault(false),
};

export const loadListMoviesSearchParams = createLoader(listMoviesSearchParams);

// YearTop movie search parameters
export const yearTopSearchParams = {
  year: parseAsInteger.withDefault(new Date().getFullYear()),
  pickType: parseAsString.withDefault('TOP_10'), // Will be validated as enum in API
  title: parseAsString.withDefault(''),
  imdb: parseAsString.withDefault(''),
  participants: parseAsArrayOf(parseAsString).withDefault([]), // array of participant slugs
  page: parseAsInteger.withDefault(1),
  limit: parseAsInteger.withDefault(30),
};

export const loadYearTopSearchParams = createLoader(yearTopSearchParams);

// IMDB LTA rating page filters
export const imdbLtaRateSearchParams = {
  filter: parseAsString.withDefault('pending'),
  short: parseAsBoolean.withDefault(false),
  page: parseAsInteger.withDefault(1),
  limit: parseAsInteger.withDefault(30),
};

export const loadImdbLtaRateSearchParams = createLoader(imdbLtaRateSearchParams);

// Oscalos archive edition page: tab (server) and the member whose ballot is open (client)
const oscarArchiveViews = ['tabla', 'categorias'] as const;

const oscarArchiveSearchParams = {
  vista: parseAsStringLiteral(oscarArchiveViews).withDefault('tabla'),
  miembro: parseAsString,
};

export const loadOscarArchiveSearchParams = createLoader(
  oscarArchiveSearchParams,
);

// ¿Qué veo hoy? (/que-veo): scope, filters and one "Ver más" page counter per section
const queVeoSearchParams = {
  disponible: parseAsStringLiteral(['pais', 'servicios'] as const),
  pagina: parseAsInteger.withDefault(1), // "Del top MAM"
  paginaListas: parseAsInteger.withDefault(1), // "De las listas"
  paginaLta: parseAsInteger.withDefault(1), // "De IMDB LTA"
  mostrarVistas: parseAsBoolean.withDefault(false), // show the movies the member saw
  // Filters; cleaned by `cleanQueVeoFilters`
  genero: parseAsArrayOf(parseAsString).withDefault([]), // genre names
  pais: parseAsArrayOf(parseAsString).withDefault([]), // country codes
  director: parseAsString,
  ...extraFilterSearchParams,
};

export const loadQueVeoSearchParams = createLoader(queVeoSearchParams);
/** Builds /que-veo links that keep the filters. */
export const serializeQueVeo = createSerializer(queVeoSearchParams);
