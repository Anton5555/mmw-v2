'use server';

import { revalidatePath } from 'next/cache';
import { movePickToDraft } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { yearTopPickInputSchema, type YearTopPickInput } from '@/lib/validations/year-top';

export async function moveYearTopPickToDraftAction(input: YearTopPickInput) {
  return serverAction(
    {
      name: 'moveYearTopPickToDraftAction',
      fallback: 'Error al quitar la película',
    },
    async () => {
      const session = await requireUser();

      const data = yearTopPickInputSchema.parse(input);
      await movePickToDraft({
        ...data,
        userId: session.user.id,
        userName: session.user.name,
      });

      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
