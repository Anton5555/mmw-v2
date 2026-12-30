import {
  cleanQueVeoFilters,
  GENRE_LABELS,
  type QueVeoFilters,
} from '@/lib/que-veo-filters';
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

const isBlank = (answer: ModelAnswer) =>
  Object.values(answer).every((value) =>
    Array.isArray(value) ? value.length === 0 : !value
  );

/** Filters found in a text, with `keywords` in place of the parser's theme ids. */
type Merged = Omit<Found, 'themes'> & { themes: string[] };

const themeKeywords = ({ themes }: Found): string[] =>
  themes.flatMap((id) => THEMES[id].keywords);

/**
 * The parser's exact words stay, and the model fills in the rest; a typo guess
 * counts only where the model says nothing. In a delicate phrase the model
 * replaces what the parser read, except themes and the limit of a simple form.
 */
function merge(
  parsed: ParsedQuery,
  fallback: Found,
  answer: ModelAnswer,
  { directors, countries, keywords }: SearchOptions
): Merged {
  const { excluded } = parsed;
  const replaced = parsed.delicate && !isBlank(answer);
  const nothing = { genres: [], countries: [], director: null };
  const read: Found = replaced
    ? {
        ...parsed.read,
        ...nothing,
        decades: [],
        yearFrom: null,
        yearTo: null,
        minMinutes: null,
        // With a length ruled out the model's is ignored, so what was read stays.
        maxMinutes: excluded.length ? parsed.read.maxMinutes : null,
      }
    : parsed.read;
  const guesses = replaced ? nothing : fallback;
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

/**
 * Turns a member's words into ¿Qué veo hoy? filters. The database finds the
 * movies, so only real genres, countries, directors and keywords come out.
 */
export async function searchQueVeo(text: string, options: SearchOptions): Promise<QueVeoFilters> {
  const parsed = parseQuery(text, options);
  const answer =
    options.model && (parsed.delicate || parsed.unread || isEmpty(parsed.read))
      ? await options.model(text)
      : null;

  const fallback = parserFound(parsed);
  const found: Merged = answer
    ? merge(parsed, fallback, answer, options)
    : { ...fallback, themes: themeKeywords(fallback) };

  return cleanQueVeoFilters(
    {
      genero: found.genres,
      pais: found.countries,
      decada: found.decades.map(String),
      duracion: null,
      tema: found.themes,
      director: found.director,
      desde: found.yearFrom,
      hasta: found.yearTo,
      minutosMin: found.minMinutes,
      minutosMax: found.maxMinutes,
    },
    options
  );
}
