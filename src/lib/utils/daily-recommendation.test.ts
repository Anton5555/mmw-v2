import { describe, expect, it } from 'vitest';
import {
  getArgentinaDateKey,
  getDailyContentType,
  selectFromArray,
} from './daily-recommendation';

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
