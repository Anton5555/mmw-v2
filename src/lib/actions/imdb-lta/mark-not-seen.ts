'use server';

import { revalidatePath } from 'next/cache';
import { markNotSeen } from '@/lib/api/imdb-lta';
import { markNotSeenSchema } from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function markNotSeenAction(movieId: number) {
  return serverAction(
    { name: 'markNotSeenAction', fallback: 'No se pudo guardar' },
    async () => {
      const session = await requireUser();

      const validated = markNotSeenSchema.parse({ movieId });
      const result = await markNotSeen(session.user.id, validated.movieId);

      revalidatePath('/imdb-lta');
      revalidatePath('/imdb-lta/lote');
      revalidatePath('/imdb-lta/rate');
      return result;
    }
  );
}
