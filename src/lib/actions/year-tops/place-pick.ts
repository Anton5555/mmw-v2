'use server';

import { revalidatePath } from 'next/cache';
import { placePick } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import {
  yearTopPlacePickInputSchema,
  type YearTopPlacePickInput,
} from '@/lib/validations/year-top';
import { requireMember } from './session';

export async function placeYearTopPickAction(
  input: YearTopPlacePickInput
): Promise<ListActionResult> {
  try {
    const auth = await requireMember();
    if (!auth.ok) return auth;

    const data = yearTopPlacePickInputSchema.parse(input);
    await placePick({ ...data, userId: auth.user.id, userName: auth.user.name });

    revalidatePath('/year-tops/mi-top');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al mover la película');
  }
}
