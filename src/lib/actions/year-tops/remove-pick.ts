'use server';

import { revalidatePath } from 'next/cache';
import { removePick } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { yearTopPickInputSchema, type YearTopPickInput } from '@/lib/validations/year-top';

export async function removeYearTopPickAction(input: YearTopPickInput) {
  return serverAction(
    {
      name: 'removeYearTopPickAction',
      fallback: 'Error al quitar la película',
    },
    async () => {
      const session = await requireUser();

      const data = yearTopPickInputSchema.parse(input);
      await removePick({ ...data, userId: session.user.id });

      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
