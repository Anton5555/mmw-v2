import * as Sentry from '@sentry/nextjs';
import type { Event } from '@generated/prisma/client';
import { prisma } from '@/lib/db';
import { syncDiscordEvent } from '@/lib/discord/sync-event';

const SYNC_WARNING = 'El evento se guardó, pero no se pudo actualizar Discord';

/**
 * Syncs an already saved event with Discord and stores the outcome. Never
 * throws: the calendar change stands whatever happens. Not a server action, the
 * caller authenticates.
 */
export async function syncSavedEvent(
  before: Event | null,
  saved: Event
): Promise<{ event: Event; discordWarning?: string }> {
  const { ok, ...outcome } = await syncDiscordEvent(before, saved);
  let event = saved;

  if (
    outcome.discordEventId !== (saved.discordEventId ?? null) ||
    outcome.discordSyncFailed !== (saved.discordSyncFailed ?? false)
  ) {
    try {
      event = await prisma.event.update({ where: { id: saved.id }, data: outcome });
    } catch (error) {
      Sentry.captureException(error);
      return { event, discordWarning: SYNC_WARNING };
    }
  }

  return ok ? { event } : { event, discordWarning: SYNC_WARNING };
}
