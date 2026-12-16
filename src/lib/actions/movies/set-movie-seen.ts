'use server';

import { headers } from 'next/headers';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

const inputSchema = z.object({
  movieId: z.number().int().positive().max(2_147_483_647), // INT4 max
  seen: z.boolean(),
});

export type SetMovieSeenResult = { ok: true } | { ok: false; error: string };

/** Marks or unmarks a movie as seen for the signed-in member. Idempotent. */
export async function setMovieSeenAction(input: {
  movieId: number;
  seen: boolean;
}): Promise<SetMovieSeenResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return { ok: false, error: 'No autorizado' };
  }

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Película inválida.' };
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
      return { ok: false, error: 'No encontramos esa película.' };
    }
    return { ok: false, error: 'No se pudo guardar. Probá de nuevo.' };
  }

  updateTag(`seen:${userId}`);
  return { ok: true };
}
