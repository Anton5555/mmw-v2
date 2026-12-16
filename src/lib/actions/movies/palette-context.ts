'use server';

import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
import { getLists } from '@/lib/api/lists';
import { getUserMamParticipant } from '@/lib/api/mam';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';

export type PaletteContextResult =
  | {
      ok: true;
      lists: { id: number; name: string; status: 'OPEN' | 'CLOSED' | 'PUBLISHED' }[];
      hasMamParticipant: boolean;
      ltaRatingOpen: boolean;
    }
  | { ok: false; error: string };

/**
 * What the Ctrl+K palette needs to build its commands. Lists are the ones the
 * `/lists` index already shows (every status). IMDB LTA contributes the phase
 * flag only: never scores, counts or batch movies.
 */
export async function getPaletteContextAction(): Promise<PaletteContextResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return { ok: false, error: 'No autorizado' };

  try {
    const [lists, participant, phase] = await Promise.all([
      getLists(),
      getUserMamParticipant(session.user.id),
      getImdbLtaPhase(),
    ]);
    return {
      ok: true,
      lists: lists.map(({ id, name, status }) => ({ id, name, status })),
      hasMamParticipant: participant !== null,
      ltaRatingOpen: phase === 'RATING_OPEN',
    };
  } catch (error) {
    console.error('getPaletteContextAction failed', error);
    return { ok: false, error: 'No se pudo cargar el menú.' };
  }
}
