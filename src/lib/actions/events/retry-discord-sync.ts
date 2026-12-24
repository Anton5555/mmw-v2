'use server';

import { updateTag } from 'next/cache';
import { DISCORD_TIME_ERROR, eventIdSchema } from '@/lib/validations/events';
import { prisma } from '@/lib/db';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { isDiscordConfigured } from '@/lib/discord/client';
import { hasChosenTime } from '@/lib/utils/event-time';
import { syncSavedEvent } from './sync-saved-event';

/** Does whatever is still pending in Discord for an event: create, modify or delete. */
export async function retryDiscordSyncAction(eventId: string) {
  return serverAction(
    { name: 'retryDiscordSyncAction', fallback: 'No se pudo actualizar Discord' },
    async (): Promise<{ discordWarning?: string }> => {
      const session = await requireUser();
      const id = eventIdSchema.parse(eventId);

      const event = await prisma.event.findUnique({ where: { id } });

      if (!event) {
        throw new AppError('Evento no encontrado');
      }

      if (event.createdBy !== session.user.id) {
        throw new AppError(NOT_AUTHORIZED);
      }

      if (!event.discordSyncFailed || !isDiscordConfigured()) return {};

      const needsCreate =
        event.type === 'DISCORD' && event.discordSync && !event.discordEventId;
      if (needsCreate && !(hasChosenTime(event.time) && event.time > new Date())) {
        throw new AppError(DISCORD_TIME_ERROR);
      }

      const { discordWarning } = await syncSavedEvent(event, event);

      updateTag('events');

      return { discordWarning };
    }
  );
}
