import { describe, expect, it } from 'vitest';
import type { MyFavorite, MyFavorites } from '@/lib/api/member-favorites';
import { applyPlace, planDrop, refusesPlace, type FavoriteDragData } from './favorites-dnd';

const movie = (id: number) => ({ id, title: `M${id}`, note: null }) as MyFavorite;
const lists = (podium: number[], runnersUp: number[] = []): MyFavorites => ({
  podium: podium.map(movie),
  runnersUp: runnersUp.map(movie),
});
const ids = (result: MyFavorites) => ({
  podium: result.podium.map((m) => m.id),
  runnersUp: result.runnersUp.map((m) => m.id),
});

const drag = (movieId: number, from: FavoriteDragData['from']): FavoriteDragData => ({
  kind: 'year-top-movie',
  movieId,
  from,
});
const row = (zone: 'PODIUM' | 'RUNNER_UP', movieId: number) =>
  ({ kind: 'year-top-row', zone, movieId }) as const;
const zone = (name: 'PODIUM' | 'RUNNER_UP') => ({ kind: 'year-top-zone', zone: name }) as const;

const full = lists([1, 2, 3], [4, 5, 6, 7, 8]);

describe('refusesPlace', () => {
  it('refuses a sixth runner-up and a new movie with both lists full', () => {
    expect(refusesPlace(full, 1, 'RUNNER_UP')).toBe(true);
    expect(refusesPlace(full, 9, 'PODIUM')).toBe(true);
  });

  it('accepts a reorder, and a runner-up moving up into a full podium', () => {
    expect(refusesPlace(full, 8, 'RUNNER_UP')).toBe(false);
    expect(refusesPlace(full, 6, 'PODIUM')).toBe(false);
  });
});

describe('planDrop', () => {
  it('reorders by row edge, and skips a drop where it already is', () => {
    const three = lists([1, 2, 3]);
    expect(planDrop(three, drag(1, 'PODIUM'), row('PODIUM', 3), 'bottom')).toEqual({
      list: 'PODIUM',
      position: 3,
    });
    expect(planDrop(three, drag(3, 'PODIUM'), row('PODIUM', 1), 'top')).toEqual({
      list: 'PODIUM',
      position: 1,
    });
    expect(planDrop(three, drag(2, 'PODIUM'), row('PODIUM', 1), 'bottom')).toBeNull();
  });

  it('takes third place when dropped on a full podium', () => {
    const source = drag(4, 'RUNNER_UP');
    expect(planDrop(lists([1, 2, 3], [4]), source, zone('PODIUM'), null)).toEqual({
      list: 'PODIUM',
      position: 3,
    });
  });

  it('plans nothing for a refused drop', () => {
    expect(planDrop(full, drag(1, 'PODIUM'), zone('RUNNER_UP'), null)).toBeNull();
  });
});

// The same cases as member-favorites.integration.test.ts: the optimistic list must match.
describe('applyPlace', () => {
  it('sends the last of a full podium to the top of "Casi entran"', () => {
    const result = applyPlace(lists([1, 2, 3], [5]), movie(4), 'PODIUM', 1);
    expect(ids(result)).toEqual({ podium: [4, 1, 2], runnersUp: [3, 5] });
  });

  it('swaps a runner-up in when "Casi entran" is full', () => {
    const result = applyPlace(full, movie(6), 'PODIUM', 5);
    expect(ids(result)).toEqual({ podium: [1, 2, 6], runnersUp: [3, 4, 5, 7, 8] });
  });

  it('keeps a movie in one list only', () => {
    const result = applyPlace(lists([1, 2, 3], [4, 5]), movie(1), 'RUNNER_UP', 2);
    expect(ids(result)).toEqual({ podium: [2, 3], runnersUp: [4, 1, 5] });
  });
});
