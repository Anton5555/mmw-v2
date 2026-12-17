'use server';

import { createEventSchema, type CreateEventFormValues } from '@/lib/validations/events';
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
      const data = createEventSchema.parse(input);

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
          createdBy: session.user.id,
        },
      });

      updateTag('events');

      return { event };
    }
  );
}
