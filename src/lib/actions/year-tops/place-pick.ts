'use server';

import { revalidatePath } from 'next/cache';
import { placePick } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import {
  yearTopPlacePickInputSchema,
  type YearTopPlacePickInput,
} from '@/lib/validations/year-top';

export async function placeYearTopPickAction(input: YearTopPlacePickInput) {
  return serverAction(
    {
      name: 'placeYearTopPickAction',
      fallback: 'Error al mover la película',
    },
    async () => {
      const session = await requireUser();

      const data = yearTopPlacePickInputSchema.parse(input);
      await placePick({
        ...data,
        userId: session.user.id,
        userName: session.user.name,
      });

      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
