'use server';

import { remindOpenBatch } from '@/lib/api/imdb-lta-batches';
import { serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';

export async function remindOpenBatchAction() {
  return serverAction(
    {
      name: 'remindOpenBatchAction',
      fallback: 'No se pudo mandar el recordatorio',
    },
    async () => {
      await requireAdmin();
      return await remindOpenBatch();
    }
  );
}
