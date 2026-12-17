'use server';

import { getLists } from '@/lib/api/lists';
import { getUserMamParticipant } from '@/lib/api/mam';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

/**
 * What the Ctrl+K palette needs to build its commands. Lists are the ones the
 * `/lists` index already shows (every status). IMDB LTA contributes the phase
 * flag only: never scores, counts or batch movies.
 */
export async function getPaletteContextAction() {
  return serverAction(
    {
      name: 'getPaletteContextAction',
      fallback: 'No se pudo cargar el menú.',
    },
    async () => {
      const session = await requireUser();

      const [lists, participant, phase] = await Promise.all([
        getLists(),
        getUserMamParticipant(session.user.id),
        getImdbLtaPhase(),
      ]);
      return {
        lists: lists.map(({ id, name, status }) => ({ id, name, status })),
        hasMamParticipant: participant !== null,
        ltaRatingOpen: phase === 'RATING_OPEN',
      };
    }
  );
}
