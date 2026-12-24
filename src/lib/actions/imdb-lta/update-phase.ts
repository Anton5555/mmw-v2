'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { updateImdbLtaPhase } from '@/lib/api/imdb-lta';
import { updateImdbLtaPhaseSchema } from '@/lib/validations/imdb-lta';
import type { ImdbLtaPhaseValue } from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';

/**
 * Admin-only phase flip. UI: ImdbLtaAdminPhaseSwitcher on /imdb-lta/admin.
 */
export async function updateImdbLtaPhaseAction(phase: ImdbLtaPhaseValue) {
  return serverAction(
    {
      name: 'updateImdbLtaPhaseAction',
      fallback: 'No se pudo cambiar la fase',
    },
    async () => {
      await requireAdmin();

      const validated = updateImdbLtaPhaseSchema.parse({ phase });
      const result = await updateImdbLtaPhase(validated.phase);

      revalidatePath('/imdb-lta');
      revalidatePath('/imdb-lta/admin');
      revalidatePath('/imdb-lta/lote');
      revalidatePath('/imdb-lta/rate');
      revalidatePath('/imdb-lta/ranking');
      revalidatePath('/imdb-lta/resumen');
      updateTag('imdb-lta-phase');
      // The recap's club section is cached; a phase change (e.g. reopening ratings) must drop it.
      updateTag('imdb-lta-recap');
      return result;
    }
  );
}
