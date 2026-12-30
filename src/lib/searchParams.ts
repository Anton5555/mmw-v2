import {
  parseAsInteger,
  parseAsString,
  parseAsArrayOf,
  parseAsBoolean,
  parseAsStringLiteral,
  createLoader,
  createSerializer,
} from 'nuqs/server';
import { QUE_VEO_LENGTHS } from '@/lib/que-veo-filters';

export const eventsSearchParams = {
  month: parseAsInteger.withDefault(new Date().getMonth() + 1),
  year: parseAsInteger.withDefault(new Date().getFullYear()),
};

export const loadEventsSearchParams = createLoader(eventsSearchParams);

// MAM movie search parameters - simplified to match v0 design
export const mamMoviesSearchParams = {
  title: parseAsString.withDefault(''),
  imdb: parseAsString.withDefault(''),
  participants: parseAsArrayOf(parseAsString).withDefault([]), // array of participant slugs
  genre: parseAsArrayOf(parseAsString).withDefault([]), // array of genre names
  director: parseAsArrayOf(parseAsString).withDefault([]), // array of director names
  country: parseAsArrayOf(parseAsString).withDefault([]), // array of country codes
  disponible: parseAsStringLiteral(['pais', 'servicios'] as const), // streaming availability, no default
  page: parseAsInteger.withDefault(1),
  limit: parseAsInteger.withDefault(30),
  ocultarVistas: parseAsBoolean.withDefault(false), // hide the movies the member saw
};

export const loadMamMoviesSearchParams = createLoader(mamMoviesSearchParams);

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
  decada: parseAsArrayOf(parseAsString).withDefault([]), // first year of the decade
  duracion: parseAsStringLiteral(QUE_VEO_LENGTHS),
  tema: parseAsArrayOf(parseAsString).withDefault([]), // TMDB keywords
  director: parseAsString,
  desde: parseAsInteger, // exact release years
  hasta: parseAsInteger,
  minutosMin: parseAsInteger,
  minutosMax: parseAsInteger,
};

export const loadQueVeoSearchParams = createLoader(queVeoSearchParams);
/** Builds /que-veo links that keep the filters. */
export const serializeQueVeo = createSerializer(queVeoSearchParams);
