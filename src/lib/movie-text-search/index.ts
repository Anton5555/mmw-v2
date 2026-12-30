import {
  cleanMovieFilters,
  GENRE_LABELS,
  type KnownFilterValues,
  type MovieFilters,
} from '@/lib/movie-filters';
import type { ModelAnswer } from './model';
import { normalizeText } from './normalize';
import {
  consistent,
  isEmpty,
  parseQuery,
  parserFound,
  type Found,
  type ParsedQuery,
} from './parser';
import { THEMES } from './themes';

/** Keywords the model words differently from TMDB. */
const KEYWORD_ALIASES: Record<string, string> = {
  soccer: 'football (soccer)',
  teenagers: 'teenager',
  'evil children': 'evil child',
  'true story': 'based on true story',
  'based on real life': 'based on true story',
  'based on real events': 'based on true story',
  'based on a true story': 'based on true story',
};

const MAX_MODEL_KEYWORDS = 3;

/**
 * A longer list is not a region but "anything except X", which filters cannot
 * say. It is dropped: Europe, the largest region, has about 30.
 */
const MAX_MODEL_COUNTRIES = 30;

export type SearchOptions = {
  /** Director names, most films first. */
  directors: string[];
  countries: string[];
  /** Keywords stored on any movie. */
  keywords: string[];
  /** Called only for text the parser cannot read. `null` without a model. */
  model: ((text: string) => Promise<ModelAnswer | null>) | null;
  year?: number;
};

const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];

/**
 * The model's years. Years beat decades (it gives both for "antes de los 80"),
 * many decades are a range, and nothing comes back from what was ruled out.
 */
function modelYears(
  { decades, yearFrom, yearTo }: ModelAnswer,
  excluded: ParsedQuery['excluded']
) {
  const none = { decades: [] as number[], yearFrom: null, yearTo: null };
  if (excluded.years) return none;
  if (yearFrom !== null || yearTo !== null) {
    const inExcluded = excluded.decades.some(
      (decade) =>
        yearFrom !== null && yearTo !== null && yearFrom >= decade && yearTo <= decade + 9
    );
    return inExcluded ? none : { ...none, yearFrom, yearTo };
  }
  const kept = decades.filter((n) => n % 10 === 0 && !excluded.decades.includes(n));
  const from = Math.min(...kept);
  const to = Math.max(...kept) + 9;
  // A range must not take back an excluded decade.
  const range = kept.length > 3 && !excluded.decades.some((n) => n >= from && n < to);
  return range ? { ...none, yearFrom: from, yearTo: to } : { ...none, decades: kept };
}

/** Filters found in a text, with `keywords` in place of the parser's theme ids. */
type Merged = Omit<Found, 'themes'> & { themes: string[] };

const themeKeywords = ({ themes }: Found): string[] =>
  themes.flatMap((id) => THEMES[id].keywords);

/**
 * The parser's exact words stay, and the model fills in the rest; a typo guess
 * counts only where the model says nothing. In a delicate phrase the parser read
 * only the limit of a simple form, so the model decides the rest.
 */
function merge(
  parsed: ParsedQuery,
  guesses: Found,
  answer: ModelAnswer,
  { directors, countries, keywords }: SearchOptions
): Merged {
  const { excluded, read } = parsed;
  const stored = new Set(keywords);
  // What the member ruled out never comes back from the model.
  const excludedKeywords = new Set<string>(excluded.themes.flatMap((id) => THEMES[id].keywords));
  const themes = [
    ...new Set(
      answer.keywords
        .map((keyword) => keyword.trim().toLowerCase())
        .map((keyword) =>
          Object.hasOwn(KEYWORD_ALIASES, keyword) ? KEYWORD_ALIASES[keyword] : keyword
        )
        .filter((keyword) => stored.has(keyword) && !excludedKeywords.has(keyword))
    ),
  ].slice(0, MAX_MODEL_KEYWORDS);

  // The model's genres only without a usable theme: together they narrow too much.
  const genres =
    themes.length > 0
      ? []
      : answer.genres.filter(
          (name) => Object.hasOwn(GENRE_LABELS, name) && !excluded.genres.includes(name)
        );
  const modelCountries =
    answer.countries.length > MAX_MODEL_COUNTRIES
      ? []
      : answer.countries.filter(
          (code) => countries.includes(code) && !excluded.countries.includes(code)
        );
  // Empty, or in another alphabet, is no director.
  const director = normalizeText(answer.director ?? '');
  const modelDirector = director
    ? directors.find(
        (name) => normalizeText(name) === director && !excluded.directors.includes(name)
      )
    : undefined;
  const readYears =
    read.decades.length > 0 || read.yearFrom !== null || read.yearTo !== null;
  const readLength = read.minMinutes !== null || read.maxMinutes !== null;
  const years = readYears ? read : modelYears(answer, excluded);
  const length = readLength
    ? read
    : excluded.length
      ? { minMinutes: null, maxMinutes: null }
      : answer;

  return consistent({
    genres: union(read.genres, genres.length > 0 || themes.length > 0 ? genres : guesses.genres),
    countries:
      read.countries.length > 0
        ? read.countries
        : modelCountries.length > 0
          ? modelCountries
          : guesses.countries,
    themes: union(themeKeywords(read), themes),
    director: read.director ?? modelDirector ?? guesses.director,
    decades: years.decades.filter((decade) => !excluded.decades.includes(decade)),
    yearFrom: years.yearFrom,
    yearTo: years.yearTo,
    minMinutes: length.minMinutes,
    maxMinutes: length.maxMinutes,
  });
}

/** The filters of what was found: only values the database has. */
function toFilters(found: Merged, known: KnownFilterValues): MovieFilters {
  return cleanMovieFilters(
    {
      genres: found.genres,
      countries: found.countries,
      decades: found.decades.map(String),
      length: null,
      themes: found.themes,
      directors: found.director ? [found.director] : [],
      yearFrom: found.yearFrom,
      yearTo: found.yearTo,
      minMinutes: found.minMinutes,
      maxMinutes: found.maxMinutes,
    },
    known
  );
}

/** The parser alone is not enough for this text. */
const needsModel = (parsed: ParsedQuery) =>
  parsed.delicate || parsed.unread || isEmpty(parsed.read);

/**
 * The filters of a text the parser reads whole and for sure, or null. Never the
 * model. Nothing may be ruled out, and no filter read may be lost on the way.
 */
export function readCertainFilters(
  text: string,
  options: Omit<SearchOptions, 'model'>
): MovieFilters | null {
  const parsed = parseQuery(text, options);
  const rulesOut = Object.values(parsed.excluded).some((value) =>
    Array.isArray(value) ? value.length > 0 : value
  );
  if (needsModel(parsed) || rulesOut || parsed.badRange) return null;

  const { read } = parsed;
  const filters = toFilters({ ...read, themes: themeKeywords(read) }, options);
  const kept =
    filters.genres.length === read.genres.length &&
    // A region counts with any of its countries stored; a country named alone must be.
    parsed.countryGroups.every((codes) =>
      codes.some((code) => filters.countries.includes(code))
    ) &&
    filters.decades.length === read.decades.length &&
    read.themes.every((id) =>
      THEMES[id].keywords.some((keyword) => filters.themes.includes(keyword))
    ) &&
    (read.director === null || filters.directors.length > 0) &&
    filters.yearFrom === read.yearFrom &&
    filters.yearTo === read.yearTo &&
    filters.minMinutes === read.minMinutes &&
    filters.maxMinutes === read.maxMinutes;
  return kept ? filters : null;
}

/**
 * Turns a member's words into movie filters. The database finds the
 * movies, so only real genres, countries, directors and keywords come out.
 */
export async function searchMovieText(text: string, options: SearchOptions): Promise<MovieFilters> {
  const parsed = parseQuery(text, options);
  const answer =
    options.model && needsModel(parsed)
      ? await options.model(text)
      : null;

  const fallback = parserFound(parsed);
  const found: Merged = answer
    ? merge(parsed, fallback, answer, options)
    : { ...fallback, themes: themeKeywords(fallback) };

  return toFilters(found, options);
}
