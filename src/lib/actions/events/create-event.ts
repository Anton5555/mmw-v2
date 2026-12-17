'use server';

import { CreateEventFormValues } from '@/lib/validations/events';
import { updateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { randomUUID } from 'crypto';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function createEventAction(input: CreateEventFormValues) {
  return serverAction(
    { name: 'createEventAction', fallback: 'Error al crear el evento' },
    async () => {
      const session = await requireUser();

      const event = await prisma.event.create({
        data: {
          id: randomUUID(),
          title: input.title,
          description: input.description,
          month: input.month,
          day: input.day,
          year: input.year,
          time: input.time,
          type: input.type,
          createdBy: session.user.id,
        },
      });

      updateTag('events');

      return { event };
    }
  );
}
