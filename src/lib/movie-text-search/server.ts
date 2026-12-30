import { z } from 'zod';
import { getMamParticipants } from '@/lib/api/mam';
import { getMemberNames } from '@/lib/api/member-names';
import { getDirectorNamesByFilms, getMovieCountryCodes, getMovieKeywords } from '@/lib/api/movies';
import { AppError } from '@/lib/errors';
import { NO_MOVIE_FILTERS } from '@/lib/movie-filters';
import { consumeRateLimit } from '@/lib/rate-limit';
import { readCertainFilters, searchMovieText } from './index';
import { askModel, isModelConfigured } from './model';
import { scrubParticipantNames } from './participant-names';

/**
 * What the text searches of every page share. This is the only way to the
 * model, so no member name can reach it. The text is never logged or stored.
 */

const MAX_LENGTH = 200;
const textSchema = z.string().trim();

/** Model searches per member, for the whole app. Over it, the parser answers alone. */
const MODEL_SEARCHES = { windowMs: 24 * 60 * 60_000, max: 20 };

/** The trimmed text, or an error for the member. */
export function readSearchText(input: string) {
  const text = textSchema.parse(input);
  // `AppError` messages reach the member and never Sentry; neither holds the text.
  if (!text) throw new AppError('Escribí qué querés ver.');
  if (text.length > MAX_LENGTH) {
    throw new AppError(`Escribí hasta ${MAX_LENGTH} caracteres.`);
  }
  return text;
}

/** What the parser needs, all cached reads. */
async function loadParserLists() {
  const [directors, countries, keywords] = await Promise.all([
    getDirectorNamesByFilms(),
    getMovieCountryCodes(),
    getMovieKeywords(),
  ]);
  return { directors, countries, keywords };
}

export async function loadSearchLists() {
  const [lists, participants] = await Promise.all([loadParserLists(), getMamParticipants()]);
  return {
    ...lists,
    participants: participants.map(({ slug, displayName, user }) => ({
      slug,
      names: [displayName, slug, user?.name ?? ''],
    })),
  };
}

/** An IMDb ID asks for no filter. */
export const isImdbIdText = (text: string) => /^tt\d+$/i.test(text);

/** For text still being typed: parser only, so nothing leaves the app or is counted. */
export async function readTypedFilters(text: string) {
  const year = new Date().getUTCFullYear();
  return readCertainFilters(text, { ...(await loadParserLists()), year });
}

/** Counts one model search. If it cannot be counted, the parser answers alone. */
async function mayAskModel(userId: string) {
  try {
    const { allowed } = await consumeRateLimit(`que-veo-search:${userId}`, MODEL_SEARCHES);
    return allowed;
  } catch (error) {
    // The name only: a database error can quote what it was given.
    console.error(
      '[que-veo-search] rate limit failed:',
      error instanceof Error ? error.name : 'unknown'
    );
    return false;
  }
}

/** `null` when they cannot be read: then nothing may be sent. */
async function readMemberNames() {
  try {
    return await getMemberNames();
  } catch (error) {
    console.error(
      '[que-veo-search] member names failed:',
      error instanceof Error ? error.name : 'unknown'
    );
    return null;
  }
}

/** The movie filters that a member's words ask for. */
export async function readMovieFilters(
  userId: string,
  text: string,
  { directors, countries, keywords }: Awaited<ReturnType<typeof loadSearchLists>>
) {
  if (isImdbIdText(text)) return NO_MOVIE_FILTERS;
  const year = new Date().getUTCFullYear();
  return searchMovieText(text, {
    directors,
    countries,
    keywords,
    year,
    model: isModelConfigured()
      ? async (query) => {
          const names = await readMemberNames();
          if (!names) return null;
          const safe = scrubParticipantNames(query, names, directors);
          if (!safe) return null;
          const allowed = await mayAskModel(userId);
          return allowed ? askModel(safe, { countries, year }) : null;
        }
      : null,
  });
}
