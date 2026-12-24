import * as Sentry from '@sentry/nextjs';
import type { Event } from '@generated/prisma/client';
import { hasChosenTime } from '@/lib/utils/event-time';
import {
  createScheduledEvent,
  deleteScheduledEvent,
  DiscordError,
  findOwnScheduledEvent,
  isDiscordConfigured,
  modifyScheduledEvent,
} from './client';

export type SyncState = Pick<
  Event,
  | 'title'
  | 'description'
  | 'type'
  | 'time'
  | 'discordSync'
  | 'discordEventId'
  | 'discordSyncFailed'
>;

/** `ok` is false when Discord failed; the other two fields are what to store. */
export type SyncOutcome = {
  ok: boolean;
  discordEventId: string | null;
  discordSyncFailed: boolean;
};

const done = (discordEventId: string | null): SyncOutcome => ({
  ok: true,
  discordEventId,
  discordSyncFailed: false,
});

function failed(error: unknown, discordEventId: string | null): SyncOutcome {
  Sentry.withScope((scope) => {
    scope.setTag('integration', 'discord');
    Sentry.captureException(error);
  });
  return { ok: false, discordEventId, discordSyncFailed: true };
}

const isGone = (error: unknown) => error instanceof DiscordError && error.status === 404;

const toInput = (event: SyncState, start: Date) => ({
  title: event.title,
  description: event.description,
  start,
});

async function remove(id: string): Promise<SyncOutcome> {
  try {
    await deleteScheduledEvent(id);
  } catch (error) {
    if (!isGone(error)) return failed(error, id);
  }
  return done(null);
}

/**
 * Brings Discord in line with a calendar change. `before` is the event as it
 * was (null when it is new), `after` as it is now (null when it was deleted);
 * a retry passes the stored event as both. Never throws.
 */
export async function syncDiscordEvent(
  before: SyncState | null,
  after: SyncState | null
): Promise<SyncOutcome> {
  const existingId = before?.discordEventId ?? null;
  const pending = before?.discordSyncFailed ?? false;
  const unchanged = { ok: true, discordEventId: existingId, discordSyncFailed: pending };

  if (!isDiscordConfigured()) return unchanged;

  if (!after || after.type !== 'DISCORD' || !after.discordSync) {
    return existingId ? remove(existingId) : done(null);
  }

  const now = new Date();
  // Discord events that already started are left as they are.
  if (!hasChosenTime(after.time) || after.time <= now) {
    return existingId ? done(existingId) : unchanged;
  }

  const input = toInput(after, after.time);
  // A started event moved to a new time gets a new Discord event.
  const reusableId = before?.time && before.time <= now ? null : existingId;

  if (reusableId) {
    try {
      await modifyScheduledEvent(reusableId, input);
      return done(reusableId);
    } catch (error) {
      // 404: deleted in Discord, so create it again below.
      if (!isGone(error)) return failed(error, reusableId);
    }
  }

  let foundId: string | null = null;
  try {
    // An earlier create may have worked even though we got no answer.
    if (!existingId && before?.discordSyncFailed && before.discordSync && hasChosenTime(before.time)) {
      foundId = await findOwnScheduledEvent(toInput(before, before.time));
    }
    if (foundId) {
      await modifyScheduledEvent(foundId, input);
      return done(foundId);
    }
    return done(await createScheduledEvent(input));
  } catch (error) {
    return failed(error, foundId);
  }
}
