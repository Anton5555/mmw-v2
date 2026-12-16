'use server';

import { revalidatePath } from 'next/cache';
import { removePick } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import { yearTopPickInputSchema, type YearTopPickInput } from '@/lib/validations/year-top';
import { requireMember } from './session';

export async function removeYearTopPickAction(input: YearTopPickInput): Promise<ListActionResult> {
  try {
    const auth = await requireMember();
    if (!auth.ok) return auth;

    const data = yearTopPickInputSchema.parse(input);
    await removePick({ ...data, userId: auth.user.id });

    revalidatePath('/year-tops/mi-top');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al quitar la película');
  }
}
