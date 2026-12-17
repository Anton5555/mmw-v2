'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { removeMovieFromList } from '@/lib/api/lists';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import {
  listMovieInputSchema,
  type ListMovieInput,
} from '@/lib/validations/lists';

export async function removeListMovieAction(input: ListMovieInput) {
  return serverAction(
    {
      name: 'removeListMovieAction',
      fallback: 'Error al quitar la película',
    },
    async () => {
      const session = await requireUser();

      const { listId, movieId } = listMovieInputSchema.parse(input);

      // The permission check runs inside the data layer, under the list lock.
      await removeMovieFromList({
        listId,
        movieId,
        actor: { userId: session.user.id, role: session.user.role },
      });

      revalidatePath('/lists');

      updateTag('lists');
      revalidatePath(`/lists/${listId}`);
      return {};
    }
  );
}
