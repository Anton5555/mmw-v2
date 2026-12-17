'use server';

import { UpdateEventFormValues } from '@/lib/validations/events';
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

      // Verify event exists and user is the creator
      const event = await prisma.event.findUnique({
        where: { id: eventId },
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
        where: { id: eventId },
        data: {
          title: input.title,
          description: input.description,
          month: input.month,
          day: input.day,
          year: input.year,
          time: input.time,
          type: input.type,
        },
      });

      updateTag('events');

      return { event: updatedEvent };
    }
  );
}
