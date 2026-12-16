'use server';

import { revalidatePath } from 'next/cache';
import { removeDraft } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import { yearTopDraftInputSchema, type YearTopDraftInput } from '@/lib/validations/year-top';
import { requireMember } from './session';

export async function removeYearTopDraftAction(input: YearTopDraftInput): Promise<ListActionResult> {
  try {
    const auth = await requireMember();
    if (!auth.ok) return auth;

    const data = yearTopDraftInputSchema.parse(input);
    await removeDraft({ ...data, userId: auth.user.id });

    revalidatePath('/year-tops/mi-top');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al quitar del borrador');
  }
}
