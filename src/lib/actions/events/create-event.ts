'use server';

import {
  DISCORD_TIME_ERROR,
  eventSchema,
  isDiscordTimeRefused,
  type CreateEventFormValues,
} from '@/lib/validations/events';
import { isDiscordConfigured } from '@/lib/discord/client';
import { syncSavedEvent } from './sync-saved-event';
import { updateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { randomUUID } from 'crypto';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function createEventAction(input: CreateEventFormValues) {
  return serverAction(
    { name: 'createEventAction', fallback: 'Error al crear el evento' },
    async () => {
      const session = await requireUser();
      const data = eventSchema.parse(input);
      const discordSync =
        isDiscordConfigured() && data.type === 'DISCORD' && data.discordSync === true;
      if (isDiscordTimeRefused({ ...data, discordSync })) {
        throw new AppError(DISCORD_TIME_ERROR);
      }

      const event = await prisma.event.create({
        data: {
          id: randomUUID(),
          title: data.title,
          description: data.description,
          month: data.month,
          day: data.day,
          year: data.year,
          time: data.time,
          type: data.type,
          discordSync,
          // Pending until the outcome is stored: if that write fails, the
          // retry is offered and looks for the event before creating another.
          discordSyncFailed: discordSync,
          createdBy: session.user.id,
        },
      });

      const synced = await syncSavedEvent(null, event);

      updateTag('events');

      return synced;
    }
  );
}
