import { describe, expect, it } from 'vitest';
import type { MovieCardData } from '@/lib/api/movies';
import {
  applyPlan,
  planDrop,
  refusesDrop,
  type PickDragData,
  type PickLists,
} from './pick-dnd';

const movie = (id: number) => ({ id, title: `M${id}` }) as MovieCardData;
const drag = (movieId: number, from: PickDragData['from']): PickDragData => ({
  kind: 'year-top-movie',
  movieId,
  from,
});
const row = (zone: 'TOP_10' | 'WORST_3', movieId: number) =>
  ({ kind: 'year-top-row', zone, movieId }) as const;
const ids = (list: MovieCardData[]) => list.map((m) => m.id);

const lists: PickLists = {
  top10: [movie(1), movie(2), movie(3)],
  worst3: [movie(4)],
  bestSeen: null,
  drafts: [movie(9)],
};

describe('refusesDrop', () => {
  it('refuses a full list but accepts a reorder inside it', () => {
    const full: PickLists = { ...lists, top10: Array.from({ length: 10 }, (_, i) => movie(i + 1)) };
    expect(refusesDrop(full, drag(50, 'DRAFT'), 'TOP_10')).toBe(true);
    expect(refusesDrop(full, drag(3, 'TOP_10'), 'TOP_10')).toBe(false);
  });

  it('refuses a draft in the opposite list but allows the move from it', () => {
    expect(refusesDrop(lists, drag(4, 'DRAFT'), 'TOP_10')).toBe(true);
    expect(refusesDrop(lists, drag(4, 'WORST_3'), 'TOP_10')).toBe(false);
    expect(refusesDrop(lists, drag(4, 'BEST_SEEN'), 'TOP_10')).toBe(true);
  });

  it('Borrador only accepts picks', () => {
    expect(refusesDrop(lists, drag(9, 'DRAFT'), 'DRAFT')).toBe(true);
    expect(refusesDrop(lists, drag(1, 'TOP_10'), 'DRAFT')).toBe(false);
  });
});

describe('planDrop and applyPlan', () => {
  it('moving down lands on the dropped row place', () => {
    // Drag 1 below row 2: final order 2, 1, 3.
    const plan = planDrop(lists, drag(1, 'TOP_10'), row('TOP_10', 2), 'bottom');
    expect(plan).toEqual({ type: 'place', pickType: 'TOP_10', position: 2, from: 'TOP_10' });
    expect(ids(applyPlan(lists, movie(1), plan!).top10)).toEqual([2, 1, 3]);
  });

  it('dropping where it already is changes nothing', () => {
    expect(planDrop(lists, drag(2, 'TOP_10'), row('TOP_10', 3), 'top')).toBeNull();
  });

  it('moves between Top 10 and Peores, and copies into Mejor vista', () => {
    const move = planDrop(lists, drag(2, 'TOP_10'), row('WORST_3', 4), 'top')!;
    const moved = applyPlan(lists, movie(2), move);
    expect(ids(moved.top10)).toEqual([1, 3]);
    expect(ids(moved.worst3)).toEqual([2, 4]);

    const copy = planDrop(lists, drag(2, 'TOP_10'), { kind: 'year-top-zone', zone: 'BEST_SEEN' }, null)!;
    const copied = applyPlan(lists, movie(2), copy);
    expect(copied.bestSeen?.id).toBe(2);
    expect(ids(copied.top10)).toEqual([1, 2, 3]);
  });

  it('a drop on Borrador removes the pick', () => {
    const plan = planDrop(lists, drag(1, 'TOP_10'), { kind: 'year-top-zone', zone: 'DRAFT' }, null)!;
    expect(plan).toEqual({ type: 'remove', pickType: 'TOP_10' });
    const after = applyPlan(lists, movie(1), plan);
    expect(ids(after.top10)).toEqual([2, 3]);
    expect(ids(after.drafts)).toEqual([1, 9]);
    // Already a draft: not added twice.
    expect(ids(applyPlan({ ...lists, drafts: [movie(1)] }, movie(1), plan).drafts)).toEqual([1]);
  });
});
