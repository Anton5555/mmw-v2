'use server';

import { after } from 'next/server';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { markWantToWatch } from '@/lib/api/imdb-lta';
import { notifyWantToWatch } from '@/lib/api/imdb-lta-notifications';
import { markNotSeenSchema } from '@/lib/validations/imdb-lta';

export async function markWantToWatchAction(movieId: number) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    throw new Error('No autorizado');
  }

  const validated = markNotSeenSchema.parse({ movieId });
  const result = await markWantToWatch(session.user.id, validated.movieId);

  const userId = session.user.id;
  const pinnedMovieId = validated.movieId;
  // Return the promise so waitUntil keeps the invocation alive until Telegram
  // finishes. A voided fire-and-forget inside after() freezes mid-request on
  // serverless and can flush on the next action (one-step-behind notifications).
  after(() =>
    notifyWantToWatch(userId, pinnedMovieId).catch((error) => {
      console.error('Failed to notify Quiero ver on Telegram:', error);
    })
  );

  revalidatePath('/imdb-lta');
  revalidatePath('/imdb-lta/lote');
  revalidatePath('/imdb-lta/rate');
  return result;
}
