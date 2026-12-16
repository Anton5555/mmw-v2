'use server';

import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
import {
  importMovieByTmdbId,
  type ImportTmdbMovieResult,
} from '@/lib/api/movies';
import { tmdbIdSchema } from '@/lib/validations/movies';

export async function importTmdbMovieAction(
  rawTmdbId: number
): Promise<ImportTmdbMovieResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return { ok: false, error: 'No autorizado' };
  }

  const parsed = tmdbIdSchema.safeParse(rawTmdbId);
  if (!parsed.success) {
    return { ok: false, error: 'Película inválida.' };
  }

  return importMovieByTmdbId(parsed.data);
}
