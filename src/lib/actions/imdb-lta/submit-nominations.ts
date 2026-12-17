'use server';

import { revalidatePath } from 'next/cache';
import { submitNominations } from '@/lib/api/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function submitNominationsAction() {
  return serverAction(
    { name: 'submitNominationsAction', fallback: 'Error al guardar la lista' },
    async () => {
      const session = await requireUser();

      const result = await submitNominations(session.user.id);

      revalidatePath('/imdb-lta');
      return result;
    }
  );
}
