import { describe, expect, it } from 'vitest';
import { createEventSchema, getMonthEventsSchema, updateEventSchemaFor } from './events';

const base = { title: 'Cine', month: 3, day: 5 };

describe('createEventSchema', () => {
  it('accepts a recurring birthday without year or time', () => {
    expect(createEventSchema.safeParse({ ...base, type: 'BIRTHDAY' }).success).toBe(true);
    expect(
      createEventSchema.safeParse({ ...base, type: 'ANNIVERSARY', year: undefined, time: undefined })
        .success
    ).toBe(true);
  });

  it('rejects a year or time on birthdays and anniversaries', () => {
    expect(createEventSchema.safeParse({ ...base, type: 'BIRTHDAY', year: 2026 }).success).toBe(false);
    expect(
      createEventSchema.safeParse({ ...base, type: 'ANNIVERSARY', time: new Date() }).success
    ).toBe(false);
  });

  it('allows an optional year and time on one-off events', () => {
    expect(
      createEventSchema.safeParse({ ...base, type: 'DISCORD', year: 2026, time: new Date() }).success
    ).toBe(true);
    expect(createEventSchema.safeParse({ ...base, type: 'OTHER' }).success).toBe(true);
  });

  it('requires a title and a valid calendar range', () => {
    expect(createEventSchema.safeParse({ ...base, title: '', type: 'OTHER' }).success).toBe(false);
    expect(createEventSchema.safeParse({ ...base, month: 13, type: 'OTHER' }).success).toBe(false);
    expect(createEventSchema.safeParse({ ...base, day: 0, type: 'OTHER' }).success).toBe(false);
  });

  it('rejects unknown event types', () => {
    expect(createEventSchema.safeParse({ ...base, type: 'PARTY' }).success).toBe(false);
  });
});

describe('getMonthEventsSchema', () => {
  it('bounds month and year', () => {
    expect(getMonthEventsSchema.safeParse({ month: 12, year: 2026 }).success).toBe(true);
    expect(getMonthEventsSchema.safeParse({ month: 0, year: 2026 }).success).toBe(false);
    expect(getMonthEventsSchema.safeParse({ month: 1, year: 1800 }).success).toBe(false);
  });
});

describe('Discord start time', () => {
  const discord = { ...base, type: 'DISCORD' as const, year: 2026 };
  const future = new Date(Date.now() + 86_400_000);
  future.setUTCHours(23, 0, 0, 0);
  const past = new Date('2020-03-05T23:00:00Z');
  // 00:00 in Argentina (UTC-3): the member picked a day, not a time.
  const noTimeChosen = new Date('2099-03-05T03:00:00Z');

  it.each([
    ['no time', undefined],
    ['00:00 Argentina time', noTimeChosen],
    ['a past time', past],
  ])('refuses %s with the control on, and accepts it with the control off', (_name, time) => {
    const on = createEventSchema.safeParse({ ...discord, time, discordSync: true });
    expect(on.error?.issues).toEqual([
      expect.objectContaining({
        path: ['time'],
        message: 'Elegí una hora futura para crearlo en Discord',
      }),
    ]);
    expect(createEventSchema.safeParse({ ...discord, time, discordSync: false }).success).toBe(true);
  });

  it('accepts a future time, and ignores the control on other types', () => {
    expect(createEventSchema.safeParse({ ...discord, time: future, discordSync: true }).success).toBe(true);
    expect(createEventSchema.safeParse({ ...base, type: 'OTHER', discordSync: true }).success).toBe(true);
  });

  it('lets an already synced event keep a start time that has passed', () => {
    const synced = updateEventSchemaFor({ time: past, discordEventId: 'd1' });
    expect(synced.safeParse({ ...discord, time: past, discordSync: true }).success).toBe(true);
    expect(
      synced.safeParse({ ...discord, time: new Date('2020-03-06T23:00:00Z'), discordSync: true }).success
    ).toBe(false);
    const notSynced = updateEventSchemaFor({ time: past, discordEventId: null });
    expect(notSynced.safeParse({ ...discord, time: past, discordSync: true }).success).toBe(false);
  });
});
