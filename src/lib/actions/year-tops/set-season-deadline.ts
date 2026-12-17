'use server';

import { revalidatePath } from 'next/cache';
import { updateSeasonDeadline } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import {
  seasonDeadlineInputSchema,
  type SeasonDeadlineInput,
} from '@/lib/validations/year-top';
import { requireAdmin } from './session';

export async function setSeasonDeadlineAction(
  input: SeasonDeadlineInput
): Promise<ListActionResult> {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth;

    const { year, closesAt } = seasonDeadlineInputSchema.parse(input);
    const changed = await updateSeasonDeadline({ year, closesAt });
    if (!changed) {
      return { ok: false, error: 'El Top del Año cambió de estado. Recargá la página.' };
    }

    revalidatePath('/year-tops');
    revalidatePath('/year-tops/admin');
    revalidatePath('/year-tops/mi-top');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al cambiar la fecha límite');
  }
}
