'use server';

import { updateTag } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

const inputSchema = z.object({
  movieId: z.number().int().positive().max(2_147_483_647), // INT4 max
  seen: z.boolean(),
});

/** Marks or unmarks a movie as seen for the signed-in member. Idempotent. */
export async function setMovieSeenAction(input: {
  movieId: number;
  seen: boolean;
}) {
  return serverAction(
    {
      name: 'setMovieSeenAction',
      fallback: 'No se pudo guardar. Probá de nuevo.',
    },
    async () => {
      const session = await requireUser();

      const parsed = inputSchema.safeParse(input);
      if (!parsed.success) {
        throw new AppError('Película inválida.');
      }

      const { movieId, seen } = parsed.data;
      const userId = session.user.id;

      try {
        if (seen) {
          await prisma.movieSeen.upsert({
            where: { userId_movieId: { userId, movieId } },
            create: { userId, movieId },
            update: {},
          });
        } else {
          await prisma.movieSeen.deleteMany({ where: { userId, movieId } });
        }
      } catch (error) {
        if ((error as { code?: string }).code === 'P2003') {
          throw new AppError('No encontramos esa película.');
        }
        throw error;
      }

      updateTag(`seen:${userId}`);
      return {};
    }
  );
}
