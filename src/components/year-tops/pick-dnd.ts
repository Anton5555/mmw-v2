import type { MovieCardData } from '@/lib/api/movies';
import type { YearTopPickType } from '@generated/prisma/client';

/** The member's pick lists and Borrador, as the editor shows them. */
export type PickLists = {
  top10: MovieCardData[];
  worst3: MovieCardData[];
  bestSeen: MovieCardData | null;
  drafts: MovieCardData[];
};

export type DragOrigin = 'DRAFT' | YearTopPickType;
export type DropZoneId = 'DRAFT' | YearTopPickType;
type RankedType = 'TOP_10' | 'WORST_3';

export const PICK_DRAG_KIND = 'year-top-movie';
export const PICK_DROP_ROW = 'year-top-row';
export const PICK_DROP_ZONE = 'year-top-zone';

/** `Origin` is the editor's list names; the favourites editor passes its own. */
export type PickDragData<Origin extends string = DragOrigin> = {
  kind: typeof PICK_DRAG_KIND;
  movieId: number;
  from: Origin;
};

export type PickDropData =
  | { kind: typeof PICK_DROP_ROW; zone: RankedType; movieId: number }
  | { kind: typeof PICK_DROP_ZONE; zone: DropZoneId };

export type DropPlan =
  | { type: 'remove'; pickType: YearTopPickType }
  | { type: 'place'; pickType: YearTopPickType; position: number; from?: YearTopPickType };

export function isPickDrag<Origin extends string = DragOrigin>(
  data: Record<string | symbol, unknown>
): data is PickDragData<Origin> {
  return data.kind === PICK_DRAG_KIND && typeof data.movieId === 'number';
}

export function isPickDrop(data: Record<string | symbol, unknown>): data is PickDropData {
  return data.kind === PICK_DROP_ROW || data.kind === PICK_DROP_ZONE;
}

export function toEdge(edge: string | null): 'top' | 'bottom' | null {
  return edge === 'top' || edge === 'bottom' ? edge : null;
}

const isRanked = (type: DragOrigin | DropZoneId): type is RankedType =>
  type === 'TOP_10' || type === 'WORST_3';

const otherRanked = (type: RankedType): RankedType => (type === 'TOP_10' ? 'WORST_3' : 'TOP_10');

const listOf = (lists: PickLists, type: RankedType) =>
  type === 'TOP_10' ? lists.top10 : lists.worst3;

const LIMITS: Record<RankedType, number> = { TOP_10: 10, WORST_3: 3 };

/** A drop is a move (leaves the first list) only when it starts in the other ranked list. */
const isMove = (from: DragOrigin, zone: RankedType) => isRanked(from) && from !== zone;

/**
 * Mirrors the server rules (`placePick`) so a list can show it refuses a drop
 * while hovering. The server stays the authority.
 */
export function refusesDrop(lists: PickLists, source: PickDragData, zone: DropZoneId): boolean {
  const { movieId, from } = source;

  if (zone === 'DRAFT') return from === 'DRAFT';
  if (zone === 'BEST_SEEN') return lists.bestSeen?.id === movieId;

  if (listOf(lists, zone).some((m) => m.id === movieId)) return false; // reorder
  if (listOf(lists, otherRanked(zone)).some((m) => m.id === movieId) && !isMove(from, zone)) {
    return true; // Top 10 and Peores never share a movie
  }
  return listOf(lists, zone).length >= LIMITS[zone];
}

/** Final 1-based place for a drop on a row: before it (top edge) or after it (bottom edge). */
function positionForRow(
  lists: PickLists,
  source: PickDragData,
  target: Extract<PickDropData, { kind: typeof PICK_DROP_ROW }>,
  edge: 'top' | 'bottom' | null
): number {
  const list = listOf(lists, target.zone);
  const rowIndex = list.findIndex((m) => m.id === target.movieId);
  const insertBefore = edge === 'bottom' ? rowIndex + 1 : rowIndex;
  const sourceIndex = list.findIndex((m) => m.id === source.movieId);
  // Taking the dragged row out of the same list shifts everything below it up by one.
  const final = sourceIndex !== -1 && sourceIndex < insertBefore ? insertBefore - 1 : insertBefore;
  return final + 1;
}

/** What a drop means, or null when it changes nothing. */
export function planDrop(
  lists: PickLists,
  source: PickDragData,
  target: PickDropData,
  edge: 'top' | 'bottom' | null
): DropPlan | null {
  const zone = target.zone;
  if (refusesDrop(lists, source, zone)) return null;

  if (zone === 'DRAFT') {
    return source.from === 'DRAFT' ? null : { type: 'remove', pickType: source.from };
  }
  const from = source.from === 'DRAFT' ? undefined : source.from;
  if (zone === 'BEST_SEEN') return { type: 'place', pickType: 'BEST_SEEN', position: 1, from };

  const list = listOf(lists, zone);
  const position =
    target.kind === PICK_DROP_ROW
      ? positionForRow(lists, source, target, edge)
      : list.some((m) => m.id === source.movieId)
        ? list.length
        : list.length + 1;
  const index = list.findIndex((m) => m.id === source.movieId);
  if (index !== -1 && index === position - 1) return null; // dropped where it already is
  return { type: 'place', pickType: zone, position, from };
}

const insertAt = (list: MovieCardData[], movie: MovieCardData, position: number) => {
  const next = [...list];
  next.splice(Math.min(Math.max(position, 1), next.length + 1) - 1, 0, movie);
  return next;
};

/** The lists after a plan, computed the way the server will. Used for the optimistic update. */
export function applyPlan(lists: PickLists, movie: MovieCardData, plan: DropPlan): PickLists {
  if (plan.type === 'remove') {
    // The movie stays in Borrador (newest first, like the server list).
    const drafts = lists.drafts.some((m) => m.id === movie.id) ? lists.drafts : [movie, ...lists.drafts];
    if (plan.pickType === 'BEST_SEEN') return { ...lists, bestSeen: null, drafts };
    const key = plan.pickType === 'TOP_10' ? 'top10' : 'worst3';
    return { ...lists, [key]: lists[key].filter((m) => m.id !== movie.id), drafts };
  }

  if (plan.pickType === 'BEST_SEEN') return { ...lists, bestSeen: movie };

  const zone: RankedType = plan.pickType;
  const key = zone === 'TOP_10' ? 'top10' : 'worst3';
  const next = { ...lists };
  if (plan.from && isMove(plan.from, zone) && !lists[key].some((m) => m.id === movie.id)) {
    const fromKey = plan.from === 'TOP_10' ? 'top10' : 'worst3';
    next[fromKey] = lists[fromKey].filter((m) => m.id !== movie.id);
  }
  next[key] = insertAt(
    lists[key].filter((m) => m.id !== movie.id),
    movie,
    plan.position
  );
  return next;
}
