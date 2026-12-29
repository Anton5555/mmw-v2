import { cache } from 'react';
import { ImdbLtaPhase } from '@generated/prisma/client';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import { getOpenBatchHomeSummary } from '@/lib/api/imdb-lta-batches';

/**
 * The member's progress on the open lote, or null when there is nothing to
 * vote on. Read once per request: the "now" card and the IMDB LTA card share it.
 */
export const getHomeLote = cache(async (userId: string) => {
  const phase = await getImdbLtaPhase();
  if (phase !== ImdbLtaPhase.RATING_OPEN) return null;
  return getOpenBatchHomeSummary(userId);
});
