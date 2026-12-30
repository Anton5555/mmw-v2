'use server';

import {
  DISCORD_TIME_ERROR,
  eventIdSchema,
  eventSchema,
  isDiscordTimeRefused,
  type UpdateEventFormValues,
} from '@/lib/validations/events';
import { isDiscordConfigured } from '@/lib/discord/client';
import { syncSavedEvent } from './sync-saved-event';
import { updateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function updateEventAction(
  eventId: string,
  input: UpdateEventFormValues
) {
  return serverAction(
    { name: 'updateEventAction', fallback: 'Error al actualizar el evento' },
    async () => {
      const session = await requireUser();
      const id = eventIdSchema.parse(eventId);
      const data = eventSchema.parse(input);

      // Verify event exists and user is the creator
      const event = await prisma.event.findUnique({ where: { id } });

      if (!event) {
        throw new AppError('Evento no encontrado');
      }

      if (event.createdBy !== session.user.id) {
        throw new AppError(NOT_AUTHORIZED);
      }

      // Without Discord configured the stored choice is left as it is.
      const discordSync = isDiscordConfigured()
        ? data.type === 'DISCORD' && (data.discordSync ?? event.discordSync)
        : undefined;
      if (isDiscordTimeRefused({ ...data, discordSync }, event)) {
        throw new AppError(DISCORD_TIME_ERROR);
      }

      // About to create in Discord: no id yet, or a started event moving to
      // the future. Stored as pending in case the outcome cannot be written.
      const now = new Date();
      const movesToNewEvent = !!(
        event.discordEventId &&
        event.time &&
        event.time <= now &&
        data.time &&
        data.time > now
      );
      const willCreate = !!discordSync && (!event.discordEventId || movesToNewEvent);

      // Update the event
      const updatedEvent = await prisma.event.update({
        where: { id },
        data: {
          title: data.title,
          description: data.description,
          month: data.month,
          day: data.day,
          // null, not undefined: Prisma would keep the old value.
          year: data.year ?? null,
          time: data.time ?? null,
          type: data.type,
          discordSync,
          discordEventId: willCreate && movesToNewEvent ? null : undefined,
          discordSyncFailed: willCreate ? true : undefined,
        },
      });

      const synced = await syncSavedEvent(event, updatedEvent);

      updateTag('events');

      return synced;
    }
  );
}
