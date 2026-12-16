'use server';

import { revalidatePath } from 'next/cache';
import { addPick } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import { yearTopPickInputSchema, type YearTopPickInput } from '@/lib/validations/year-top';
import { requireMember } from './session';

export async function addYearTopPickAction(input: YearTopPickInput): Promise<ListActionResult> {
  try {
    const auth = await requireMember();
    if (!auth.ok) return auth;

    const data = yearTopPickInputSchema.parse(input);
    await addPick({ ...data, userId: auth.user.id, userName: auth.user.name });

    revalidatePath('/year-tops/mi-top');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al guardar la película');
  }
}
