'use server';

import { after } from 'next/server';
import { notifyListMovieAdded } from '@/lib/api/list-notifications';
import { revalidatePath, updateTag } from 'next/cache';
import { addMovieToList, getListById } from '@/lib/api/lists';
import { canAddMovie } from '@/lib/lists/permissions';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import {
  listMovieInputSchema,
  type ListMovieInput,
} from '@/lib/validations/lists';

export async function addListMovieAction(input: ListMovieInput) {
  return serverAction(
    {
      name: 'addListMovieAction',
      fallback: 'Error al agregar la película',
    },
    async () => {
      const session = await requireUser();

      const { listId, movieId } = listMovieInputSchema.parse(input);

      const list = await getListById({ id: listId });
      if (!list) {
        throw new AppError('Lista no encontrada');
      }

      if (
        !canAddMovie(list, {
          userId: session.user.id,
          role: session.user.role,
        })
      ) {
        throw new AppError(NOT_AUTHORIZED);
      }

      await addMovieToList({
        listId,
        movieId,
        addedById: session.user.id,
        expectedStatus: list.status,
      });

      // Only adds while the list is open are posted; the owner's edits during
      // review are not. Return the promise so waitUntil keeps the invocation alive.
      if (list.status === 'OPEN') {
        const userId = session.user.id;
        after(() =>
          notifyListMovieAdded(listId, movieId, userId).catch((error) => {
            console.error('Failed to post the added movie on Telegram:', error);
          })
        );
      }

      revalidatePath('/lists');

      updateTag('lists');
      revalidatePath(`/lists/${listId}`);
      return {};
    }
  );
}
