import type { ListStatus } from '@generated/prisma/client';

export type ListState = { status: ListStatus; ownerId: string | null };
export type ListActor = { userId: string; role?: string | null };

const isAdmin = (actor: ListActor) => actor.role === 'admin';
const isOwner = (list: ListState, actor: ListActor) =>
  list.ownerId !== null && list.ownerId === actor.userId;

/** OPEN: any member. CLOSED: owner or admin. PUBLISHED: nobody. */
export function canAddMovie(list: ListState, actor: ListActor): boolean {
  if (list.status === 'OPEN') return true;
  if (list.status === 'CLOSED') return isOwner(list, actor) || isAdmin(actor);
  return false;
}

/**
 * OPEN: admin, or the member who added the movie. CLOSED: owner or admin.
 * PUBLISHED: nobody.
 */
export function canRemoveMovie(
  list: ListState,
  actor: ListActor,
  addedById: string | null
): boolean {
  if (list.status === 'OPEN') {
    return isAdmin(actor) || (addedById !== null && addedById === actor.userId);
  }
  if (list.status === 'CLOSED') return isOwner(list, actor) || isAdmin(actor);
  return false;
}

export function canCloseList(list: ListState, actor: ListActor): boolean {
  return list.status === 'OPEN' && isAdmin(actor);
}

export function canReopenList(list: ListState, actor: ListActor): boolean {
  return list.status === 'CLOSED' && isAdmin(actor);
}

export function canApproveList(list: ListState, actor: ListActor): boolean {
  return (
    list.status === 'CLOSED' && (isOwner(list, actor) || isAdmin(actor))
  );
}
