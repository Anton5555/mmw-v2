'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { openSeason } from '@/lib/api/year-top-submission';
import { toFailure, type ListActionResult } from '@/lib/lists/action-result';
import { openSeasonInputSchema, type OpenSeasonInput } from '@/lib/validations/year-top';
import { requireAdmin } from './session';

export async function openSeasonAction(input: OpenSeasonInput): Promise<ListActionResult> {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth;

    const { year, closesAt } = openSeasonInputSchema.parse(input);
    await openSeason({ year, closesAt: closesAt ?? null });

    updateTag('year-tops');
    revalidatePath('/year-tops');
    revalidatePath('/year-tops/admin');
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al abrir el Top del Año');
  }
}
