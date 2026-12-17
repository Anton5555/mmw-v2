'use server';

import { revalidatePath } from 'next/cache';
import { addNomination } from '@/lib/api/imdb-lta';
import { movieIdSchema } from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function addNominationAction(movieId: number) {
  return serverAction(
    { name: 'addNominationAction', fallback: 'Error al agregar la película' },
    async () => {
      const session = await requireUser();

      const validated = movieIdSchema.parse({ movieId });
      const result = await addNomination(session.user.id, validated.movieId);

      revalidatePath('/imdb-lta');
      return result;
    }
  );
}
