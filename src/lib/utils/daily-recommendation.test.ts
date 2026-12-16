import { describe, expect, it } from 'vitest';
import {
  dateKeyToUTCDate,
  getArgentinaDateKey,
  getDailyContentType,
  getDateSeed,
  selectFromArray,
} from './daily-recommendation';

describe('getDateSeed', () => {
  it('sums the char codes of the YYYY-MM-DD key', () => {
    const expected = [...'2026-03-05'].reduce((a, c) => a + c.charCodeAt(0), 0);
    expect(getDateSeed('2026-03-05')).toBe(expected);
  });
});

describe('getArgentinaDateKey', () => {
  it('is still the previous day in Argentina after UTC midnight', () => {
    expect(getArgentinaDateKey(new Date('2026-12-16T01:00:00Z'))).toBe('2026-12-15');
  });

  it('moves to the next day at 03:00 UTC', () => {
    expect(getArgentinaDateKey(new Date('2026-12-16T03:30:00Z'))).toBe('2026-12-16');
  });

  it('adds a day offset, crossing month and year ends', () => {
    expect(getArgentinaDateKey(new Date('2026-01-31T15:00:00Z'), 1)).toBe('2026-02-01');
    expect(getArgentinaDateKey(new Date('2026-12-31T15:00:00Z'), 1)).toBe('2027-01-01');
  });
});

describe('dateKeyToUTCDate', () => {
  it('returns UTC midnight of the key', () => {
    expect(dateKeyToUTCDate('2026-12-15').toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
});

describe('getDailyContentType', () => {
  it('rotates movie -> list -> participant by seed % 3', () => {
    expect(getDailyContentType(0)).toBe('movie');
    expect(getDailyContentType(1)).toBe('list');
    expect(getDailyContentType(2)).toBe('participant');
    expect(getDailyContentType(3)).toBe('movie');
  });
});

describe('selectFromArray', () => {
  it('selects by seed modulo length', () => {
    expect(selectFromArray(['a', 'b', 'c'], 4)).toBe('b');
    expect(selectFromArray(['a', 'b', 'c'], 3)).toBe('a');
  });

  it('throws on an empty array', () => {
    expect(() => selectFromArray([], 1)).toThrow('Cannot select from empty array');
  });
});
