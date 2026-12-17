'use server';

import * as z from 'zod';
import { getMovieById } from '@/lib/tmdb';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';

export interface MoviePreview {
  title: string;
  originalTitle: string;
  posterUrl: string;
  imdbId: string;
}

const previewIdsSchema = z
  .array(z.string().regex(/^tt\d{7,8}$/))
  .min(1, { error: 'No se proporcionaron IDs de IMDB' });

export async function previewMoviesAction(movieIds: string[]) {
  return serverAction(
    {
      name: 'previewMoviesAction',
      fallback: 'Error al obtener la vista previa',
    },
    async () => {
      await requireAdmin();

      const parsed = previewIdsSchema.safeParse(movieIds);
      if (!parsed.success) {
        throw new AppError(
          movieIds.length === 0
            ? 'No se proporcionaron IDs de IMDB'
            : 'Los IDs de IMDB deben tener el formato correcto (ej: tt1234567)'
        );
      }

      const previews = await Promise.all(
        parsed.data.map(async (imdbId): Promise<MoviePreview> => {
          const movieData = await getMovieById(imdbId);
          if (!movieData) {
            throw new AppError(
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

      return { previews };
    }
  );
}
