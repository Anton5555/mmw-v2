'use server';

import { revalidatePath } from 'next/cache';
import { addDraft } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { yearTopDraftInputSchema, type YearTopDraftInput } from '@/lib/validations/year-top';

export async function addYearTopDraftAction(input: YearTopDraftInput) {
  return serverAction(
    {
      name: 'addYearTopDraftAction',
      fallback: 'Error al guardar en el borrador',
    },
    async () => {
      const session = await requireUser();

      const data = yearTopDraftInputSchema.parse(input);
      await addDraft({ ...data, userId: session.user.id });

      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
