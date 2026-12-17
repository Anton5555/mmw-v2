'use server';

import { revalidatePath } from 'next/cache';
import { setSeasonStatus } from '@/lib/api/year-top-submission';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import { seasonYearInputSchema, type SeasonYearInput } from '@/lib/validations/year-top';

export async function closeSeasonAction(input: SeasonYearInput) {
  return serverAction(
    {
      name: 'closeSeasonAction',
      fallback: 'Error al cerrar el Top del Año',
    },
    async () => {
      await requireAdmin();

      const { year } = seasonYearInputSchema.parse(input);
      const changed = await setSeasonStatus({ year, from: 'OPEN', to: 'CLOSED' });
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
