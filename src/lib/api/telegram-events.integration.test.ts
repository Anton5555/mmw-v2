import { beforeEach, describe, expect, it } from 'vitest';
import type { EventType } from '@generated/prisma/client';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createUser } from '../../../tests/integration/factories';
import { getEventsToRemind } from './telegram-events';

// 20:00 on 5 March 2026 in Argentina.
const now = new Date('2026-03-05T23:00:00Z');
const minutesAhead = (minutes: number, from = now) =>
  new Date(from.getTime() + minutes * 60_000);

let userId: string;

beforeEach(async () => {
  await resetDatabase();
  userId = (await createUser()).id;
});

async function createEvent(
  id: string,
  time: Date | null,
  over: { type?: EventType; year?: number | null } = {}
) {
  await prisma.event.create({
    data: {
      id,
      title: id,
      month: 3,
      day: 5,
      year: 2026,
      time,
      type: 'DISCORD',
      createdBy: userId,
      ...over,
    },
  });
}

const ids = async (at = now) => (await getEventsToRemind(at)).map((e) => e.id);

describe('getEventsToRemind', () => {
  it('includes events up to 60 minutes ahead, not later or already started ones', async () => {
    await createEvent('in-60', minutesAhead(60));
    await createEvent('in-30', minutesAhead(30), { type: 'IN_PERSON' });
    await createEvent('in-1', minutesAhead(1), { type: 'OTHER' });
    await createEvent('in-61', minutesAhead(61));
    await createEvent('starting-now', now);
    await createEvent('started', minutesAhead(-1));

    expect(await ids()).toEqual(['in-1', 'in-30', 'in-60']);
  });

  it('leaves out birthdays, anniversaries, events without a year or time', async () => {
    await createEvent('birthday', minutesAhead(30), { type: 'BIRTHDAY' });
    await createEvent('anniversary', minutesAhead(30), { type: 'ANNIVERSARY' });
    await createEvent('yearless', minutesAhead(30), { year: null });
    await createEvent('timeless', null);

    expect(await ids()).toEqual([]);
  });

  it('leaves out events at 00:00 Argentina time', async () => {
    const lateEvening = new Date('2026-03-06T02:30:00Z'); // 23:30 in Argentina
    await createEvent('midnight', new Date('2026-03-06T03:00:00Z'));
    await createEvent('after-midnight', new Date('2026-03-06T03:30:00Z'));

    expect(await ids(lateEvening)).toEqual(['after-midnight']);
  });
});
