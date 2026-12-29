import { describe, expect, it } from 'vitest';
import { pickHomeNow, pickHomeLists } from './now';

type Input = Parameters<typeof pickHomeNow>[0];

const todayKey = '2026-12-29';
const lote: Input['lote'] = { batchNumber: 4, movies: [], doneCount: 1, total: 3 };
const openList: Input['openList'] = { id: 7, name: 'Abierta', imgUrl: '' };

const event = (
  id: string,
  day: number,
  { month = 12, year = 2026 as number | null, type = 'DISCORD' } = {}
) => ({ id, day, month, year, type }) as unknown as Input['events'][number];

const pick = (input: Partial<Input>) =>
  pickHomeNow({ lote: null, events: [], openList: null, todayKey, ...input });

const pickedEvent = (input: Partial<Input>) => {
  const now = pick(input);
  return now?.kind === 'event'
    ? { id: now.event.id, dateKey: now.dateKey, isToday: now.isToday }
    : now;
};

describe('pickHomeNow', () => {
  it('puts a lote with votes missing before an event of today and an open list', () => {
    expect(pick({ lote, events: [event('a', 29)], openList })).toEqual({
      kind: 'lote',
      lote,
    });
  });

  it('skips a finished or empty lote', () => {
    for (const done of [{ ...lote, doneCount: 3 }, { ...lote, doneCount: 0, total: 0 }]) {
      expect(pick({ lote: done, openList })?.kind).toBe('list');
    }
  });

  it('puts an event of today or tomorrow before an open list', () => {
    expect(pickedEvent({ events: [event('a', 29)], openList })).toEqual({
      id: 'a',
      dateKey: '2026-12-29',
      isToday: true,
    });
    expect(pickedEvent({ events: [event('b', 30)], openList })).toEqual({
      id: 'b',
      dateKey: '2026-12-30',
      isToday: false,
    });
  });

  it('ignores an event two days away', () => {
    expect(pick({ events: [event('a', 31)], openList })?.kind).toBe('list');
  });

  it('counts a yearly event of 1 January on 31 December', () => {
    expect(
      pickedEvent({
        events: [event('a', 1, { month: 1, year: null })],
        todayKey: '2026-12-31',
      })
    ).toEqual({ id: 'a', dateKey: '2027-01-01', isToday: false });
  });

  it('puts today before tomorrow, even for a birthday', () => {
    const events = [event('tomorrow', 30), event('today', 29, { type: 'BIRTHDAY' })];
    expect(pickedEvent({ events })).toMatchObject({ id: 'today' });
  });

  it('puts an event members can join before a birthday or anniversary of the same day', () => {
    const events = [
      event('birthday', 29, { type: 'BIRTHDAY' }),
      event('anniversary', 29, { type: 'ANNIVERSARY' }),
      event('first', 29, { type: 'IN_PERSON' }),
      event('second', 29),
    ];
    expect(pickedEvent({ events })).toMatchObject({ id: 'first' });
  });

  it('falls back to the open list, then to nothing', () => {
    expect(pick({ openList })).toEqual({ kind: 'list', list: openList });
    expect(pick({})).toBeNull();
  });
});

describe('pickHomeLists', () => {
  const lists = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const newest = ['a', 'b', 'c', 'd', 'e'];

  it('has no older list with 5 lists or fewer', () => {
    expect(pickHomeLists(newest, todayKey)).toEqual({ newest, older: undefined });
  });

  it('never takes the older list from the newest ones', () => {
    expect(pickHomeLists(lists.slice(0, 6), todayKey)).toEqual({ newest, older: 'f' });
  });

  it('keeps one older list all day and moves to the next one the day after', () => {
    const picks = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].map(
      (key) => pickHomeLists(lists, key).older
    );
    expect(pickHomeLists(lists, '2026-12-29').older).toBe(picks[0]);
    expect(picks.slice(0, 3).sort()).toEqual(['f', 'g', 'h']);
    expect(picks[3]).toBe(picks[0]);
  });
});
