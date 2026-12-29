import { describe, expect, it } from 'vitest';
import { getNextOccurrenceKey } from './event-time';

const yearly = (month: number, day: number) => ({ month, day, year: null });

describe('getNextOccurrenceKey', () => {
  it.each([
    ['29 February in a non-leap year', yearly(2, 29), '2027-01-10', '2027-02-28'],
    ['29 February in a leap year', yearly(2, 29), '2028-01-10', '2028-02-29'],
    ['29 February once 28 February has passed', yearly(2, 29), '2027-03-01', '2028-02-29'],
    ['29 February on 28 February of a non-leap year', yearly(2, 29), '2027-02-28', '2027-02-28'],
    ['a yearly event today', yearly(12, 29), '2026-12-29', '2026-12-29'],
    ['a yearly event yesterday', yearly(12, 28), '2026-12-29', '2027-12-28'],
    ['a dated event', { month: 3, day: 5, year: 2030 }, '2026-12-29', '2030-03-05'],
  ])('handles %s', (_label, event, todayKey, expected) => {
    expect(getNextOccurrenceKey(event, todayKey)).toBe(expected);
  });
});
