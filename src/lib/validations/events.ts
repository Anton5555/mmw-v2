import { z } from 'zod';
import { EventTypeSchema } from './generated';
import { hasChosenTime } from '@/lib/utils/event-time';

export const getMonthEventsSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(1900).max(2100),
});

export type GetMonthEventsSchema = z.infer<typeof getMonthEventsSchema>;

export const eventIdSchema = z.string().min(1);

export const DISCORD_TIME_ERROR = 'Elegí una hora futura para crearlo en Discord';

/** What the database already holds, when an event is being edited. */
type StoredStart = { time: Date | null; discordEventId: string | null };

/**
 * A Discord event needs a future start time. The exception is an event that is
 * already in Discord and keeps the start it had, so its creator can still edit
 * it after it began.
 */
export function isDiscordTimeRefused(
  data: { type: string; time?: Date; discordSync?: boolean },
  stored?: StoredStart,
  now = new Date()
): boolean {
  if (data.type !== 'DISCORD' || !data.discordSync) return false;
  if (!hasChosenTime(data.time)) return true;
  if (data.time > now) return false;
  return !(stored?.discordEventId && stored.time?.getTime() === data.time.getTime());
}

/** Field shapes only. The actions apply the Discord rule themselves. */
export const eventSchema = z
  .object({
    title: z.string().min(1, { error: 'El título es requerido' }),
    description: z.string().optional(),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    type: EventTypeSchema,
    discordSync: z.boolean().optional(),
  })
  .and(
    z.discriminatedUnion('type', [
      z.object({
        type: z.enum(['BIRTHDAY', 'ANNIVERSARY']),
        year: z.undefined().optional(),
        time: z.undefined().optional(),
      }),
      z.object({
        type: z.enum(['DISCORD', 'IN_PERSON', 'OTHER']),
        year: z.number().int().min(1900).max(2100).optional(),
        time: z.date().optional(),
      }),
    ])
  );

function withDiscordTimeRule(stored?: StoredStart) {
  return eventSchema.superRefine((data, ctx) => {
    if (isDiscordTimeRefused(data, stored)) {
      ctx.addIssue({ code: 'custom', path: ['time'], message: DISCORD_TIME_ERROR });
    }
  });
}

export const createEventSchema = withDiscordTimeRule();

export type CreateEventFormValues = z.infer<typeof createEventSchema>;

export const updateEventSchemaFor = (stored: StoredStart) => withDiscordTimeRule(stored);

export type UpdateEventFormValues = z.infer<typeof eventSchema>;
