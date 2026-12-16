'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { publishSeason } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import { seasonYearInputSchema, type SeasonYearInput } from '@/lib/validations/year-top';
import { requireAdmin } from './session';

export async function publishSeasonAction(input: SeasonYearInput): Promise<ListActionResult> {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth;

    const { year } = seasonYearInputSchema.parse(input);
    const published = await publishSeason(year);
    if (!published) {
      return { ok: false, error: 'El Top del Año cambió de estado. Recargá la página.' };
    }

    updateTag('year-tops');
    revalidatePath('/year-tops', 'layout');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al publicar el Top del Año');
  }
}
