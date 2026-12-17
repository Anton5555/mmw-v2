'use server';

import { revalidatePath } from 'next/cache';
import { removeNomination } from '@/lib/api/imdb-lta';
import { movieIdSchema } from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function removeNominationAction(movieId: number) {
  return serverAction(
    {
      name: 'removeNominationAction',
      fallback: 'Error al eliminar la película',
    },
    async () => {
      const session = await requireUser();

      const validated = movieIdSchema.parse({ movieId });
      const result = await removeNomination(session.user.id, validated.movieId);

      revalidatePath('/imdb-lta');
      return result;
    }
  );
}
