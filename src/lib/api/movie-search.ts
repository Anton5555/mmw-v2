import { prisma } from '@/lib/db';
import type { Prisma } from '@generated/prisma/client';
import { IMDB_ID_REGEX } from '@/lib/validations/imdb-lta';

const MIN_SEARCH_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;
/**
 * pg_trgm's default word-similarity threshold (0.6) misses a missing accent
 * ("cienaga" vs "ciénaga" scores ~0.45) and one-typo queries, so the fuzzy
 * branch runs with a lower one. Exact and prefix matches still sort first.
 */
const WORD_SIMILARITY_THRESHOLD = '0.4';

/** What a search result row carries. Never IMDB LTA data (scores stay hidden until RATING_CLOSED). */
export type MovieSearchResult = {
  id: number;
  title: string;
  originalTitle: string;
  originalLanguage: string;
  year: number;
  posterUrl: string;
  mamRank: number | null;
  inPublishedList: boolean;
};

/** Trim, collapse whitespace and cap the length. */
function cleanQuery(raw: string) {
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY_LENGTH).trim();
}

/** Cleaned query with `\`, `%` and `_` escaped, ready for `ILIKE '%…%'`. */
export function normalizeSearchQuery(raw: string) {
  return cleanQuery(raw).replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function isImdbIdQuery(query: string) {
  return IMDB_ID_REGEX.test(query);
}

/**
 * Filter for the free-text title box on MAM and Top del Año. `tt` followed by
 * digits, even a partial ID, matches `imdbId`; anything else matches titles.
 */
export function titleSearchWhere(title: string): Prisma.MovieWhereInput {
  const trimmed = title.trim();
  if (/^tt\d+$/i.test(trimmed)) {
    return { imdbId: { contains: trimmed, mode: 'insensitive' } };
  }
  return {
    OR: [
      { title: { contains: title, mode: 'insensitive' } },
      { originalTitle: { contains: title, mode: 'insensitive' } },
    ],
  };
}

/**
 * Searches every Movie row (title, original title or IMDb id). Database only,
 * never TMDB. Parameters are bound by the tagged template.
 */
export async function searchMovies(
  rawQuery: string,
  limit = 10
): Promise<MovieSearchResult[]> {
  const query = cleanQuery(rawQuery);
  if (query.length < MIN_SEARCH_LENGTH) return [];

  if (isImdbIdQuery(query)) {
    return prisma.$queryRaw<MovieSearchResult[]>`
      SELECT m.id, m.title, m."originalTitle", m."originalLanguage",
        EXTRACT(YEAR FROM m."releaseDate")::int AS "year",
        m."posterUrl", m."mamRank",
        EXISTS (
          SELECT 1 FROM "MovieList" ml
          JOIN "List" l ON l.id = ml."listId"
          WHERE ml."movieId" = m.id AND l.status = 'PUBLISHED'
        ) AS "inPublishedList"
      FROM "Movie" m
      WHERE m."imdbId" = ${query}
      LIMIT ${limit}::int`;
  }

  const escaped = normalizeSearchQuery(query);
  const contains = `%${escaped}%`;
  const prefix = `${escaped}%`;

  // SET LOCAL needs a transaction; the threshold applies to the `<%` operator below.
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`;
    return tx.$queryRaw<MovieSearchResult[]>`
      SELECT m.id, m.title, m."originalTitle", m."originalLanguage",
        EXTRACT(YEAR FROM m."releaseDate")::int AS "year",
        m."posterUrl", m."mamRank",
        EXISTS (
          SELECT 1 FROM "MovieList" ml
          JOIN "List" l ON l.id = ml."listId"
          WHERE ml."movieId" = m.id AND l.status = 'PUBLISHED'
        ) AS "inPublishedList"
      FROM "Movie" m
      WHERE m.title ILIKE ${contains}
        OR m."originalTitle" ILIKE ${contains}
        OR ${query} <% m.title
        OR ${query} <% m."originalTitle"
      ORDER BY
        (m.title ILIKE ${prefix} OR m."originalTitle" ILIKE ${prefix}) DESC,
        GREATEST(
          word_similarity(${query}, m.title),
          word_similarity(${query}, m."originalTitle")
        ) DESC,
        m."mamRank" ASC NULLS LAST,
        m.title ASC
      LIMIT ${limit}::int`;
  });
}

type PrimaryHomeRow = {
  hasMam: boolean;
  listId: number | null;
  hasYearTop: boolean;
  hasImdbLta: boolean;
};

/**
 * The page that owns a movie, used for "Abrir página completa" when the current
 * page's context does not contain it. Order: MAM, first published list, year
 * tops, IMDB LTA, then `/year-tops/movie/[id]` (its loader accepts any movie).
 * Returns null when the movie does not exist. Only existence is read; no LTA data.
 */
export async function getMoviePrimaryHref(
  movieId: number
): Promise<string | null> {
  const rows = await prisma.$queryRaw<PrimaryHomeRow[]>`
    SELECT
      m."mamTotalPicks" > 0 AS "hasMam",
      (
        SELECT ml."listId" FROM "MovieList" ml
        JOIN "List" l ON l.id = ml."listId"
        WHERE ml."movieId" = m.id AND l.status = 'PUBLISHED'
        ORDER BY ml."listId" ASC
        LIMIT 1
      ) AS "listId",
      EXISTS (SELECT 1 FROM "YearTopPick" y WHERE y."movieId" = m.id) AS "hasYearTop",
      EXISTS (SELECT 1 FROM "ImdbLtaNomination" n WHERE n."movieId" = m.id) AS "hasImdbLta"
    FROM "Movie" m
    WHERE m.id = ${movieId}::int`;

  const row = rows[0];
  if (!row) return null;
  if (row.hasMam) return `/mam/movie/${movieId}`;
  if (row.listId != null) return `/lists/movie/${movieId}?listId=${row.listId}`;
  if (row.hasYearTop) return `/year-tops/movie/${movieId}`;
  if (row.hasImdbLta) return `/imdb-lta/movie/${movieId}`;
  return `/year-tops/movie/${movieId}`;
}
