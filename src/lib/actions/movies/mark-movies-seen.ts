'use server';

import { updateTag } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

const inputSchema = z.object({
  movieIds: z
    .array(z.number().int().positive().max(2_147_483_647)) // INT4 max
    .min(1)
    .max(1000),
});

/**
 * Marks several movies as seen for the signed-in member. Idempotent. It only
 * marks: unmarking stays one at a time, so a slip cannot remove many marks.
 */
export async function markMoviesSeenAction(input: { movieIds: number[] }) {
  return serverAction(
    {
      name: 'markMoviesSeenAction',
      fallback: 'No se pudo guardar. Probá de nuevo.',
    },
    async () => {
      const session = await requireUser();

      const parsed = inputSchema.safeParse(input);
      if (!parsed.success) {
        throw new AppError('Películas inválidas.');
      }

      const userId = session.user.id;
      const data = [...new Set(parsed.data.movieIds)].map((movieId) => ({
        userId,
        movieId,
      }));

      try {
        await prisma.movieSeen.createMany({ data, skipDuplicates: true });
      } catch (error) {
        if ((error as { code?: string }).code === 'P2003') {
          throw new AppError('No encontramos alguna de esas películas.');
        }
        throw error;
      }

      updateTag(`seen:${userId}`);
      return {};
    }
  );
}
