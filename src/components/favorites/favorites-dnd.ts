import {
  PICK_DROP_ROW,
  PICK_DROP_ZONE,
  type PickDragData,
} from '@/components/year-tops/pick-dnd';
import type { MyFavorite, MyFavorites } from '@/lib/api/member-favorites';
import { FAVORITE_LIMITS } from '@/lib/favorites';
import type { MemberFavoriteList } from '@generated/prisma/client';

export type FavoriteDragData = PickDragData<MemberFavoriteList>;

export type FavoriteDropData = { zone: MemberFavoriteList } & (
  | { kind: typeof PICK_DROP_ROW; movieId: number }
  | { kind: typeof PICK_DROP_ZONE }
);

const KEY = { PODIUM: 'podium', RUNNER_UP: 'runnersUp' } as const;

const has = (list: MyFavorite[], movieId: number) => list.some((m) => m.id === movieId);

/** Mirrors `placeFavorite`'s refusals. The server stays the authority. */
export function refusesPlace(
  lists: MyFavorites,
  movieId: number,
  zone: MemberFavoriteList
): boolean {
  const target = lists[KEY[zone]];
  if (has(target, movieId) || target.length < FAVORITE_LIMITS[zone]) return false;
  if (zone === 'RUNNER_UP') return true;
  // A full podium bumps its last movie, which needs room in "Casi entran".
  return (
    lists.runnersUp.filter((m) => m.id !== movieId).length >= FAVORITE_LIMITS.RUNNER_UP
  );
}

/** Where a drop puts the movie, or null when it changes nothing or is refused. */
export function planDrop(
  lists: MyFavorites,
  source: FavoriteDragData,
  target: FavoriteDropData,
  edge: 'top' | 'bottom' | null
): { list: MemberFavoriteList; position: number } | null {
  const { zone } = target;
  if (refusesPlace(lists, source.movieId, zone)) return null;

  const list = lists[KEY[zone]];
  const index = list.findIndex((m) => m.id === source.movieId);
  let position = index === -1 ? list.length + 1 : list.length;
  if (target.kind === PICK_DROP_ROW) {
    const row = list.findIndex((m) => m.id === target.movieId);
    const before = edge === 'bottom' ? row + 1 : row;
    // Taking the dragged row out of the same list shifts everything below it up by one.
    position = (index !== -1 && index < before ? before - 1 : before) + 1;
  }
  position = Math.min(position, FAVORITE_LIMITS[zone]);

  if (index !== -1 && index === position - 1) return null;
  return { list: zone, position };
}

/** The lists after a placement, computed the way the server will. For the optimistic update. */
export function applyPlace(
  lists: MyFavorites,
  movie: MyFavorite,
  zone: MemberFavoriteList,
  position: number
): MyFavorites {
  const podium = lists.podium.filter((m) => m.id !== movie.id);
  const runnersUp = lists.runnersUp.filter((m) => m.id !== movie.id);
  const target = zone === 'PODIUM' ? podium : runnersUp;
  target.splice(
    Math.min(Math.max(position, 1), FAVORITE_LIMITS[zone], target.length + 1) - 1,
    0,
    movie
  );
  if (zone === 'PODIUM') runnersUp.unshift(...podium.splice(FAVORITE_LIMITS.PODIUM));
  return { podium, runnersUp };
}
