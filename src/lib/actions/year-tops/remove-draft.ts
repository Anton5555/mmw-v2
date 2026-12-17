'use server';

import { revalidatePath } from 'next/cache';
import { removeDraft } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { yearTopDraftInputSchema, type YearTopDraftInput } from '@/lib/validations/year-top';

export async function removeYearTopDraftAction(input: YearTopDraftInput) {
  return serverAction(
    {
      name: 'removeYearTopDraftAction',
      fallback: 'Error al quitar del borrador',
    },
    async () => {
      const session = await requireUser();

      const data = yearTopDraftInputSchema.parse(input);
      await removeDraft({ ...data, userId: session.user.id });

      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
