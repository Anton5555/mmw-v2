import { describe, expect, it } from 'vitest';
import { shuffle } from './utils';

describe('shuffle', () => {
  it('keeps the same elements and does not mutate the input', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const result = shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result).not.toBe(input);
    expect([...result].sort()).toEqual(input);
  });
});
