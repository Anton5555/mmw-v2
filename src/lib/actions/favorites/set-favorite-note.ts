'use server';

import { updateTag } from 'next/cache';
import { setFavoriteNote } from '@/lib/api/member-favorites';
import { requireUser } from '@/lib/auth-guards';
import { serverAction } from '@/lib/errors';
import {
  setFavoriteNoteInputSchema,
  type SetFavoriteNoteInput,
} from '@/lib/validations/favorites';

export async function setFavoriteNoteAction(input: SetFavoriteNoteInput) {
  return serverAction(
    { name: 'setFavoriteNoteAction', fallback: 'Error al guardar la nota' },
    async () => {
      const session = await requireUser();
      const data = setFavoriteNoteInputSchema.parse(input);
      await setFavoriteNote({ ...data, userId: session.user.id });

      updateTag(`favorites:${session.user.id}`);
      return {};
    }
  );
}
