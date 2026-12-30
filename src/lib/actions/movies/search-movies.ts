'use server';

import { after } from 'next/server';
import { z } from 'zod';
import {
  getMoviePrimaryHref,
  searchMovies,
  type MovieSearchResult,
} from '@/lib/api/movie-search';
import { serverAction } from '@/lib/errors';
import { countryOptions, nameMovieFilters, type MovieFilters } from '@/lib/movie-filters';
import { isModelConfigured } from '@/lib/movie-text-search/model';
import { normalizeText } from '@/lib/movie-text-search/normalize';
import { isImdbIdText, readTypedFilters } from '@/lib/movie-text-search/server';
import { themeLabel } from '@/lib/movie-text-search/themes';
import { queVeoParams } from '@/lib/que-veo-filters';
import { serializeQueVeo } from '@/lib/searchParams';
import { requireUser } from '@/lib/auth-guards';

// As long as the box of ¿Qué veo? takes; titles are matched on the first 100.
const queryInputSchema = z.string().trim().min(2).max(200);

/** How long ready titles wait for the row. */
const ROW_WAIT_MS = 150;

const NO_ROWS = { certain: null, ask: null };

/** The palette row that leads to ¿Qué veo?. */
export type PaletteRow =
  | { kind: 'filters'; href: string; labels: string[] }
  | { kind: 'ask'; privacyNote: boolean };

function filtersRow(filters: MovieFilters): PaletteRow {
  const named = nameMovieFilters(filters, {
    countries: countryOptions(filters.countries),
    directorNames: filters.directors,
    themes: filters.themes.map((value) => ({ value, label: themeLabel(value) })),
  });
  return {
    kind: 'filters',
    href: serializeQueVeo('/que-veo', { ...queVeoParams(filters), disponible: 'pais' }),
    labels: named.map(({ label }) => label),
  };
}

/**
 * The rows a typed text can have: its filters when the parser is certain, else
 * the offer to ask. Any failure gives neither, so the titles are not affected.
 */
async function readRows(text: string) {
  if (isImdbIdText(text)) return NO_ROWS;
  try {
    const filters = await readTypedFilters(text);
    if (filters) return { certain: filtersRow(filters), ask: null };
    // One short word is a title half typed.
    if (text.length < 4 && !/\s/.test(text)) return NO_ROWS;
    const ask: PaletteRow = { kind: 'ask', privacyNote: isModelConfigured() };
    return { certain: null, ask };
  } catch (error) {
    // The name only: an error can quote what it was given.
    console.error(
      '[palette-search] filters failed:',
      error instanceof Error ? error.name : 'unknown'
    );
    return NO_ROWS;
  }
}

/** `rows`, or none when they are not ready in time. `readRows` never rejects. */
async function inTime(rows: ReturnType<typeof readRows>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ROW_WAIT_MS);
  });
  try {
    const found = await Promise.race([rows, late]);
    if (found) return found;
    // Lets the cached lists finish loading, so the next search has its row.
    after(() => rows);
    return NO_ROWS;
  } finally {
    clearTimeout(timer);
  }
}

/** False for look-alikes only: the fuzzy match finds "Scorned" for "scorsese". */
function hasTypedTitle(results: MovieSearchResult[], text: string) {
  const typed = normalizeText(text);
  // Empty for another alphabet, and every title would contain it.
  return (
    typed !== '' &&
    results.some(({ title, originalTitle }) =>
      [title, originalTitle].some((name) => normalizeText(name).includes(typed))
    )
  );
}

/** Global movie search (Ctrl+K). Any signed-in member; database only, never TMDB or a model. */
export async function searchMoviesAction(raw: string) {
  return serverAction(
    {
      name: 'searchMoviesAction',
      fallback: 'No se pudo buscar. Probá de nuevo.',
    },
    async () => {
      await requireUser();

      const parsed = queryInputSchema.safeParse(raw);
      // Too short (or too long) is not an error: the palette just shows its hint.
      if (!parsed.success) return { results: [], row: null };

      const rows = readRows(parsed.data);
      const results = await searchMovies(parsed.data);
      const { certain, ask } = await inTime(rows);
      return { results, row: certain ?? (hasTypedTitle(results, parsed.data) ? null : ask) };
    }
  );
}

/** Page that owns a movie (Ctrl+Enter in the palette). Null when unknown. */
export async function getMoviePrimaryHrefAction(movieId: number) {
  return serverAction(
    {
      name: 'getMoviePrimaryHrefAction',
      fallback: 'No se pudo abrir la página.',
    },
    async () => {
      await requireUser();

      const parsed = z
        .number()
        .int()
        .positive()
        .max(2_147_483_647)
        .safeParse(movieId);
      if (!parsed.success) return { href: null };

      return { href: await getMoviePrimaryHref(parsed.data) };
    }
  );
}
