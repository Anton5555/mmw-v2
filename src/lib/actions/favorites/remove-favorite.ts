'use server';

import { updateTag } from 'next/cache';
import { removeFavorite } from '@/lib/api/member-favorites';
import { requireUser } from '@/lib/auth-guards';
import { serverAction } from '@/lib/errors';
import {
  removeFavoriteInputSchema,
  type RemoveFavoriteInput,
} from '@/lib/validations/favorites';

export async function removeFavoriteAction(input: RemoveFavoriteInput) {
  return serverAction(
    { name: 'removeFavoriteAction', fallback: 'Error al quitar la película' },
    async () => {
      const session = await requireUser();
      const data = removeFavoriteInputSchema.parse(input);
      await removeFavorite({ ...data, userId: session.user.id });

      updateTag(`favorites:${session.user.id}`);
      return {};
    }
  );
}
