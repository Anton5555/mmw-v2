'use server';

import * as z from 'zod';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { getMovieById } from '@/lib/tmdb';
import { NOT_AUTHORIZED, toFailure } from '@/lib/lists/action-result';

export interface MoviePreview {
  title: string;
  originalTitle: string;
  posterUrl: string;
  imdbId: string;
}

const previewIdsSchema = z
  .array(z.string().regex(/^tt\d{7,8}$/))
  .min(1, { error: 'No se proporcionaron IDs de IMDB' });

type PreviewResult =
  | { ok: true; previews: MoviePreview[] }
  | { ok: false; error: string };

export async function previewMoviesAction(
  movieIds: string[]
): Promise<PreviewResult> {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session || session.user.role !== 'admin') {
      return { ok: false, error: NOT_AUTHORIZED };
    }

    const parsed = previewIdsSchema.safeParse(movieIds);
    if (!parsed.success) {
      return {
        ok: false,
        error: movieIds.length === 0
          ? 'No se proporcionaron IDs de IMDB'
          : 'Los IDs de IMDB deben tener el formato correcto (ej: tt1234567)',
      };
    }

    const previews = await Promise.all(
      parsed.data.map(async (imdbId) => {
        const movieData = await getMovieById(imdbId);
        if (!movieData) {
          throw new Error(
            `No se pudo obtener la información de la película ${imdbId}`
          );
        }
        return {
          title: movieData.title,
          originalTitle: movieData.original_title,
          posterUrl: movieData.poster_path || '',
          imdbId: movieData.imdbId,
        };
      })
    );

    return { ok: true, previews };
  } catch (error) {
    // Admin-only: the TMDB message names the movie that failed.
    return toFailure(error, 'Error al obtener la vista previa', {
      exposeMessage: true,
    });
  }
}
