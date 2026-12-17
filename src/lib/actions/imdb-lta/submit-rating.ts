'use server';

import { logBackgroundTelegramError } from '@/lib/utils/telegram-error';
import { after } from 'next/server';
import { revalidatePath, updateTag } from 'next/cache';
import { submitRating } from '@/lib/api/imdb-lta';
import { notifyBatchAllRatedIfDone } from '@/lib/api/imdb-lta-notifications';
import { submitRatingSchema } from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function submitRatingAction(movieId: number, score: number) {
  return serverAction(
    { name: 'submitRatingAction', fallback: 'Error al guardar el puntaje' },
    async () => {
      const session = await requireUser();

      const validated = submitRatingSchema.parse({ movieId, score });
      const result = await submitRating(
        session.user.id,
        validated.movieId,
        validated.score
      );

      const userId = session.user.id;
      // Return the promise so waitUntil keeps the invocation alive until Telegram
      // finishes. A voided fire-and-forget inside after() freezes mid-request on
      // serverless and can flush on the next action (one-step-behind notifications).
      after(() =>
        notifyBatchAllRatedIfDone(userId, validated.movieId).catch((error) => {
          logBackgroundTelegramError('Failed to notify batch all-rated on Telegram:', error);
        })
      );

      // A rated movie counts as seen on ¿Qué veo hoy?.
      updateTag(`seen:${userId}`);
      revalidatePath('/imdb-lta');
      revalidatePath('/imdb-lta/lote');
      revalidatePath('/imdb-lta/rate');
      revalidatePath('/imdb-lta/ranking');
      return result;
    }
  );
}
