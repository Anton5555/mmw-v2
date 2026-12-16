'use server';

import { revalidatePath } from 'next/cache';
import { movePick } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import { yearTopMovePickInputSchema, type YearTopMovePickInput } from '@/lib/validations/year-top';
import { requireMember } from './session';

export async function moveYearTopPickAction(input: YearTopMovePickInput): Promise<ListActionResult> {
  try {
    const auth = await requireMember();
    if (!auth.ok) return auth;

    const data = yearTopMovePickInputSchema.parse(input);
    await movePick({ ...data, userId: auth.user.id });

    revalidatePath('/year-tops/mi-top');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al mover la película');
  }
}
