'use server';

import { revalidatePath } from 'next/cache';
import { addPick } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { yearTopPickInputSchema, type YearTopPickInput } from '@/lib/validations/year-top';

export async function addYearTopPickAction(input: YearTopPickInput) {
  return serverAction(
    {
      name: 'addYearTopPickAction',
      fallback: 'Error al guardar la película',
    },
    async () => {
      const session = await requireUser();

      const data = yearTopPickInputSchema.parse(input);
      await addPick({
        ...data,
        userId: session.user.id,
        userName: session.user.name,
      });

      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
