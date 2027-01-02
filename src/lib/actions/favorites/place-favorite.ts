'use server';

import { updateTag } from 'next/cache';
import { placeFavorite } from '@/lib/api/member-favorites';
import { requireUser } from '@/lib/auth-guards';
import { serverAction } from '@/lib/errors';
import {
  placeFavoriteInputSchema,
  type PlaceFavoriteInput,
} from '@/lib/validations/favorites';

export async function placeFavoriteAction(input: PlaceFavoriteInput) {
  return serverAction(
    { name: 'placeFavoriteAction', fallback: 'Error al guardar la película' },
    async () => {
      const session = await requireUser();
      const data = placeFavoriteInputSchema.parse(input);
      await placeFavorite({ ...data, userId: session.user.id });

      updateTag(`favorites:${session.user.id}`);
      return {};
    }
  );
}
