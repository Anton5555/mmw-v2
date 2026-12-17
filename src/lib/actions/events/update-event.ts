'use server';

import {
  eventIdSchema,
  updateEventSchema,
  type UpdateEventFormValues,
} from '@/lib/validations/events';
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
      const data = updateEventSchema.parse(input);

      // Verify event exists and user is the creator
      const event = await prisma.event.findUnique({
        where: { id },
        select: { createdBy: true },
      });

      if (!event) {
        throw new AppError('Evento no encontrado');
      }

      if (event.createdBy !== session.user.id) {
        throw new AppError(NOT_AUTHORIZED);
      }

      // Update the event
      const updatedEvent = await prisma.event.update({
        where: { id },
        data: {
          title: data.title,
          description: data.description,
          month: data.month,
          day: data.day,
          year: data.year,
          time: data.time,
          type: data.type,
        },
      });

      updateTag('events');

      return { event: updatedEvent };
    }
  );
}
