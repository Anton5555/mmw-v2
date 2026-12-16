'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { revalidatePath, updateTag } from 'next/cache';
import { updateImdbLtaPhase } from '@/lib/api/imdb-lta';
import { updateImdbLtaPhaseSchema } from '@/lib/validations/imdb-lta';
import type { ImdbLtaPhaseValue } from '@/lib/validations/imdb-lta';

/**
 * Admin-only phase flip. UI: ImdbLtaAdminPhaseSwitcher on /imdb-lta/admin.
 */
export async function updateImdbLtaPhaseAction(phase: ImdbLtaPhaseValue) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user || session.user.role !== 'admin') {
    throw new Error('No autorizado');
  }

  const validated = updateImdbLtaPhaseSchema.parse({ phase });
  const result = await updateImdbLtaPhase(validated.phase);

  revalidatePath('/imdb-lta');
  revalidatePath('/imdb-lta/admin');
  revalidatePath('/imdb-lta/lote');
  revalidatePath('/imdb-lta/rate');
  revalidatePath('/imdb-lta/ranking');
  revalidatePath('/imdb-lta/resumen');
  // The recap's club section is cached; a phase change (e.g. reopening ratings) must drop it.
  updateTag('imdb-lta-recap');
  return result;
}
