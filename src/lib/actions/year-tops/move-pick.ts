'use server';

import { revalidatePath } from 'next/cache';
import { movePick } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { yearTopMovePickInputSchema, type YearTopMovePickInput } from '@/lib/validations/year-top';

export async function moveYearTopPickAction(input: YearTopMovePickInput) {
  return serverAction(
    {
      name: 'moveYearTopPickAction',
      fallback: 'Error al mover la película',
    },
    async () => {
      const session = await requireUser();

      const data = yearTopMovePickInputSchema.parse(input);
      await movePick({ ...data, userId: session.user.id });

      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
