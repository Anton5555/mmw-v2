'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { openSeason } from '@/lib/api/year-top-submission';
import { serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import { openSeasonInputSchema, type OpenSeasonInput } from '@/lib/validations/year-top';

export async function openSeasonAction(input: OpenSeasonInput) {
  return serverAction(
    {
      name: 'openSeasonAction',
      fallback: 'Error al abrir el Top del Año',
    },
    async () => {
      await requireAdmin();

      const { year, closesAt } = openSeasonInputSchema.parse(input);
      await openSeason({ year, closesAt: closesAt ?? null });

      updateTag('year-tops');
      revalidatePath('/year-tops');
      revalidatePath('/year-tops/admin');
      return {};
    }
  );
}
