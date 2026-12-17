'use server';

import { updateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function deleteEventAction(eventId: string) {
  return serverAction(
    { name: 'deleteEventAction', fallback: 'No se pudo eliminar el evento' },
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

      // Delete the event
      await prisma.event.delete({
        where: { id: eventId },
      });

      updateTag('events');

      return {};
    }
  );
}
