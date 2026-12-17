'use server';

import { sendBatchDiscussion } from '@/lib/api/imdb-lta-batches';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';

export async function sendBatchDiscussionAction(movieId: number) {
  return serverAction(
    {
      name: 'sendBatchDiscussionAction',
      fallback: 'No se pudo mandar el mensaje',
    },
    async () => {
      await requireAdmin();
      if (!Number.isInteger(movieId) || movieId <= 0) {
        throw new AppError('Película inválida');
      }
      return await sendBatchDiscussion(movieId);
    }
  );
}
