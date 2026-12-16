'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { revalidatePath, updateTag } from 'next/cache';
import { removeMovieFromList } from '@/lib/api/lists';
import {
  NOT_AUTHORIZED,
  toFailure,
  type ListActionResult,
} from '@/lib/lists/action-result';
import {
  listMovieInputSchema,
  type ListMovieInput,
} from '@/lib/validations/lists';

export async function removeListMovieAction(
  input: ListMovieInput
): Promise<ListActionResult> {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session?.user) {
      return { ok: false, error: NOT_AUTHORIZED };
    }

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
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al quitar la película');
  }
}
