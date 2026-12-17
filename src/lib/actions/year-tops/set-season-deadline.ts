'use server';

import { revalidatePath } from 'next/cache';
import { updateSeasonDeadline } from '@/lib/api/year-top-submission';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import {
  seasonDeadlineInputSchema,
  type SeasonDeadlineInput,
} from '@/lib/validations/year-top';

export async function setSeasonDeadlineAction(input: SeasonDeadlineInput) {
  return serverAction(
    {
      name: 'setSeasonDeadlineAction',
      fallback: 'Error al cambiar la fecha límite',
    },
    async () => {
      await requireAdmin();

      const { year, closesAt } = seasonDeadlineInputSchema.parse(input);
      const changed = await updateSeasonDeadline({ year, closesAt });
      if (!changed) {
        throw new AppError('El Top del Año cambió de estado. Recargá la página.');
      }

      revalidatePath('/year-tops');
      revalidatePath('/year-tops/admin');
      revalidatePath('/year-tops/mi-top');
      return {};
    }
  );
}
