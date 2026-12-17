import { describe, expect, it } from 'vitest';
import { cn, shuffle } from './utils';

describe('cn', () => {
  it('joins class names and drops falsy values', () => {
    expect(cn('a', false && 'b', undefined, 'c')).toBe('a c');
  });

  it('lets later Tailwind classes override conflicting earlier ones', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4');
  });
});

describe('shuffle', () => {
  it('keeps the same elements and does not mutate the input', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const result = shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result).not.toBe(input);
    expect([...result].sort()).toEqual(input);
  });

  it('handles empty and single-item lists', () => {
    expect(shuffle([])).toEqual([]);
    expect(shuffle(['a'])).toEqual(['a']);
  });
});
