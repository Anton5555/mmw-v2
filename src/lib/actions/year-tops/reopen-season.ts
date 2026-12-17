'use server';

import { revalidatePath } from 'next/cache';
import { setSeasonStatus } from '@/lib/api/year-top-submission';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import { seasonYearInputSchema, type SeasonYearInput } from '@/lib/validations/year-top';

export async function reopenSeasonAction(input: SeasonYearInput) {
  return serverAction(
    {
      name: 'reopenSeasonAction',
      fallback: 'Error al reabrir el Top del Año',
    },
    async () => {
      await requireAdmin();

      const { year } = seasonYearInputSchema.parse(input);
      const changed = await setSeasonStatus({ year, from: 'CLOSED', to: 'OPEN' });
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
