'use server';

import { logBackgroundTelegramError } from '@/lib/utils/telegram-error';
import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { markWantToWatch } from '@/lib/api/imdb-lta';
import { notifyWantToWatch } from '@/lib/api/imdb-lta-notifications';
import { markNotSeenSchema } from '@/lib/validations/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function markWantToWatchAction(movieId: number) {
  return serverAction(
    { name: 'markWantToWatchAction', fallback: 'No se pudo guardar' },
    async () => {
      const session = await requireUser();

      const validated = markNotSeenSchema.parse({ movieId });
      const result = await markWantToWatch(session.user.id, validated.movieId);

      const userId = session.user.id;
      const pinnedMovieId = validated.movieId;
      // Return the promise so waitUntil keeps the invocation alive until Telegram
      // finishes. A voided fire-and-forget inside after() freezes mid-request on
      // serverless and can flush on the next action (one-step-behind notifications).
      after(() =>
        notifyWantToWatch(userId, pinnedMovieId).catch((error) => {
          logBackgroundTelegramError('Failed to notify Quiero ver on Telegram:', error);
        })
      );

      revalidatePath('/imdb-lta');
      revalidatePath('/imdb-lta/lote');
      revalidatePath('/imdb-lta/rate');
      return result;
    }
  );
}
