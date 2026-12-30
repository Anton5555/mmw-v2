'use server';

import { z } from 'zod';
import { getDirectorNamesByFilms, getMovieCountryCodes, getMovieKeywords } from '@/lib/api/movies';
import { requireUser } from '@/lib/auth-guards';
import { AppError, serverAction } from '@/lib/errors';
import { hasMovieFilters } from '@/lib/movie-filters';
import { queVeoParams } from '@/lib/que-veo-filters';
import { searchQueVeo } from '@/lib/que-veo-search';
import { askModel, isModelConfigured } from '@/lib/que-veo-search/model';
import { consumeRateLimit } from '@/lib/rate-limit';

const MAX_LENGTH = 200;
const textSchema = z.string().trim();

/** Model searches per member. Over it, the parser answers alone. */
const MODEL_SEARCHES = { windowMs: 24 * 60 * 60_000, max: 20 };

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

/** The ¿Qué veo hoy? filters that a member's words ask for. The text is never logged or stored. */
export async function searchQueVeoAction(input: string) {
  return serverAction(
    { name: 'searchQueVeo', fallback: 'No se pudo buscar. Probá con los filtros.' },
    async () => {
      const session = await requireUser();
      const text = textSchema.parse(input);
      // `AppError` messages reach the member and never Sentry; neither holds the text.
      if (!text) throw new AppError('Escribí qué querés ver.');
      if (text.length > MAX_LENGTH) {
        throw new AppError(`Escribí hasta ${MAX_LENGTH} caracteres.`);
      }
      const [directors, countries, keywords] = await Promise.all([
        getDirectorNamesByFilms(),
        getMovieCountryCodes(),
        getMovieKeywords(),
      ]);
      const year = new Date().getUTCFullYear();

      const filters = await searchQueVeo(text, {
        directors,
        countries,
        keywords,
        year,
        model: isModelConfigured()
          ? async (query) => {
              const allowed = await mayAskModel(session.user.id);
              return allowed ? askModel(query, { countries, year }) : null;
            }
          : null,
      });
      if (!hasMovieFilters(filters)) {
        throw new AppError('No entendimos la búsqueda. Probá con los filtros.');
      }
      return { params: queVeoParams(filters) };
    }
  );
}
