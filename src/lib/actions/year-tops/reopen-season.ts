'use server';

import { revalidatePath } from 'next/cache';
import { setSeasonStatus } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import { seasonYearInputSchema, type SeasonYearInput } from '@/lib/validations/year-top';
import { requireAdmin } from './session';

export async function reopenSeasonAction(input: SeasonYearInput): Promise<ListActionResult> {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth;

    const { year } = seasonYearInputSchema.parse(input);
    const changed = await setSeasonStatus({ year, from: 'CLOSED', to: 'OPEN' });
    if (!changed) {
      return { ok: false, error: 'El Top del Año cambió de estado. Recargá la página.' };
    }

    revalidatePath('/year-tops');
    revalidatePath('/year-tops/admin');
    revalidatePath('/year-tops/mi-top');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al reabrir el Top del Año');
  }
}
