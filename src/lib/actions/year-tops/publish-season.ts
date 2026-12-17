'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { publishSeason } from '@/lib/api/year-top-submission';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import { seasonYearInputSchema, type SeasonYearInput } from '@/lib/validations/year-top';

export async function publishSeasonAction(input: SeasonYearInput) {
  return serverAction(
    {
      name: 'publishSeasonAction',
      fallback: 'Error al publicar el Top del Año',
    },
    async () => {
      await requireAdmin();

      const { year } = seasonYearInputSchema.parse(input);
      const published = await publishSeason(year);
      if (!published) {
        throw new AppError('El Top del Año cambió de estado. Recargá la página.');
      }

      updateTag('year-tops');
      revalidatePath('/year-tops', 'layout');
      return {};
    }
  );
}
