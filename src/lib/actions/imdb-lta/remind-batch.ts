'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { remindOpenBatch } from '@/lib/api/imdb-lta-batches';

async function requireAdmin() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    throw new Error('No autorizado');
  }

  if (session.user.role !== 'admin') {
    throw new Error('Solo admins pueden mandar el recordatorio');
  }
}

/**
 * Returns the error instead of throwing: production replaces thrown server
 * action messages with React #441, so the admin would not see why it failed.
 */
export async function remindOpenBatchAction(): Promise<
  { ok: true; batchNumber: number } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const result = await remindOpenBatch();
    return { ok: true, ...result };
  } catch (error) {
    console.error('[imdb-lta] remindOpenBatch failed:', error);
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : 'No se pudo mandar el recordatorio',
    };
  }
}
