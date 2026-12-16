import { describe, expect, it } from 'vitest';
import { rankScores } from './rank-scores';

describe('rankScores', () => {
  it('gives tied scores the same rank and skips the next one', () => {
    expect(rankScores([5, 5, 3, 2, 2, 1])).toEqual([1, 1, 3, 4, 4, 6]);
  });

  it('treats a missing score as 0 for ties but ranks it last', () => {
    expect(rankScores([4, null, null])).toEqual([1, 2, 2]);
  });

  it('is empty for no ballots', () => {
    expect(rankScores([])).toEqual([]);
  });
});
