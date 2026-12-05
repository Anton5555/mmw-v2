'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { sendBatchDiscussion } from '@/lib/api/imdb-lta-batches';

async function requireAdmin() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    throw new Error('No autorizado');
  }

  if (session.user.role !== 'admin') {
    throw new Error('Solo admins pueden mandar el "Charlemos de"');
  }
}

/**
 * Returns the error instead of throwing: production replaces thrown server
 * action messages with React #441, so the admin would not see why it failed.
 */
export async function sendBatchDiscussionAction(
  movieId: number
): Promise<
  | { ok: true; batchNumber: number; title: string }
  | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    if (!Number.isInteger(movieId) || movieId <= 0) {
      throw new Error('Película inválida');
    }
    const result = await sendBatchDiscussion(movieId);
    return { ok: true, ...result };
  } catch (error) {
    console.error('[imdb-lta] sendBatchDiscussion failed:', error);
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : 'No se pudo mandar el mensaje',
    };
  }
}
