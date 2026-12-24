import * as Sentry from '@sentry/nextjs';
import type { Event } from '@generated/prisma/client';
import { prisma } from '@/lib/db';
import { hasChosenTime } from '@/lib/utils/event-time';
import {
  createScheduledEvent,
  deleteScheduledEvent,
  DiscordError,
  findOwnScheduledEvents,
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

/** "Cannot update a finished event": it was cancelled or ended in Discord. */
const FINISHED_EVENT = 180000;
const isFinished = (error: unknown) =>
  error instanceof DiscordError && error.code === FINISHED_EVENT;

const toInput = (event: SyncState, start: Date) => ({
  title: event.title,
  description: event.description,
  start,
});

/**
 * The Discord event a create may have left behind without us learning its id:
 * a match that no calendar row holds. `before` must be pending.
 */
async function findLeftover(before: SyncState): Promise<string | null> {
  if (!before.discordSyncFailed || !hasChosenTime(before.time)) return null;
  const ids = await findOwnScheduledEvents(toInput(before, before.time));
  if (ids.length === 0) return null;
  const rows = await prisma.event.findMany({
    where: { discordEventId: { in: ids } },
    select: { discordEventId: true },
  });
  const claimed = new Set(rows.map((row) => row.discordEventId));
  return ids.find((id) => !claimed.has(id)) ?? null;
}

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
    if (existingId) return remove(existingId);
    // Not `before.discordSync`: on a retry after "control off" it is false.
    try {
      const leftoverId = before ? await findLeftover(before) : null;
      return leftoverId ? remove(leftoverId) : done(null);
    } catch (error) {
      return failed(error, null);
    }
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
      // Deleted, cancelled or ended in Discord, so create it again below.
      if (!isGone(error) && !isFinished(error)) return failed(error, reusableId);
    }
  }

  let foundId: string | null = null;
  try {
    // An earlier create may have worked even though we got no answer.
    if (!existingId && before) {
      foundId = await findLeftover(before);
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
