import { describe, expect, it } from 'vitest';
import {
  canAddMovie,
  canApproveList,
  canCloseList,
  canRemoveMovie,
  canReopenList,
} from './permissions';

const owner = { userId: 'owner', role: 'user' };
const member = { userId: 'member', role: 'user' };
const other = { userId: 'other', role: 'user' };
const admin = { userId: 'admin', role: 'admin' };

const open = { status: 'OPEN', ownerId: 'owner' } as const;
const closed = { status: 'CLOSED', ownerId: 'owner' } as const;
const published = { status: 'PUBLISHED', ownerId: 'owner' } as const;
const oldList = { status: 'PUBLISHED', ownerId: null } as const;

describe('canAddMovie', () => {
  it('any member can add to an open list', () => {
    expect(canAddMovie(open, member)).toBe(true);
    expect(canAddMovie(open, owner)).toBe(true);
    expect(canAddMovie(open, admin)).toBe(true);
  });

  it('only owner or admin can add to a closed list', () => {
    expect(canAddMovie(closed, owner)).toBe(true);
    expect(canAddMovie(closed, admin)).toBe(true);
    expect(canAddMovie(closed, member)).toBe(false);
  });

  it('nobody can add to a published list', () => {
    expect(canAddMovie(published, owner)).toBe(false);
    expect(canAddMovie(published, admin)).toBe(false);
    expect(canAddMovie(published, member)).toBe(false);
  });
});

describe('canRemoveMovie', () => {
  it('a member can remove a movie they added to an open list', () => {
    expect(canRemoveMovie(open, member, 'member')).toBe(true);
  });

  it('a member cannot remove a movie someone else added', () => {
    expect(canRemoveMovie(open, member, 'other')).toBe(false);
    expect(canRemoveMovie(open, owner, 'other')).toBe(false);
  });

  it('a member cannot remove a movie with no recorded adder', () => {
    expect(canRemoveMovie(open, member, null)).toBe(false);
  });

  it('admin can remove any movie from an open list', () => {
    expect(canRemoveMovie(open, admin, 'other')).toBe(true);
    expect(canRemoveMovie(open, admin, null)).toBe(true);
  });

  it('owner or admin can remove any movie from a closed list', () => {
    expect(canRemoveMovie(closed, owner, 'other')).toBe(true);
    expect(canRemoveMovie(closed, admin, 'other')).toBe(true);
  });

  it('a non-owner member cannot remove from a closed list, even their own add', () => {
    expect(canRemoveMovie(closed, member, 'member')).toBe(false);
  });

  it('nobody can remove from a published list', () => {
    expect(canRemoveMovie(published, admin, 'admin')).toBe(false);
    expect(canRemoveMovie(published, owner, 'owner')).toBe(false);
  });
});

describe('close, reopen and approve', () => {
  it('only admin can close an open list', () => {
    expect(canCloseList(open, admin)).toBe(true);
    expect(canCloseList(open, owner)).toBe(false);
    expect(canCloseList(open, member)).toBe(false);
  });

  it('a list that is not open cannot be closed', () => {
    expect(canCloseList(closed, admin)).toBe(false);
    expect(canCloseList(published, admin)).toBe(false);
  });

  it('only admin can reopen a closed list', () => {
    expect(canReopenList(closed, admin)).toBe(true);
    expect(canReopenList(closed, owner)).toBe(false);
    expect(canReopenList(open, admin)).toBe(false);
    expect(canReopenList(published, admin)).toBe(false);
  });

  it('owner can approve a closed list', () => {
    expect(canApproveList(closed, owner)).toBe(true);
  });

  it('admin can approve a closed list as fallback', () => {
    expect(canApproveList(closed, admin)).toBe(true);
  });

  it('a member who is not the owner cannot approve', () => {
    expect(canApproveList(closed, other)).toBe(false);
  });

  it('an open or published list cannot be approved', () => {
    expect(canApproveList(open, owner)).toBe(false);
    expect(canApproveList(published, owner)).toBe(false);
  });
});

describe('old lists without owner', () => {
  it('old lists without owner are read-only', () => {
    expect(canAddMovie(oldList, admin)).toBe(false);
    expect(canRemoveMovie(oldList, admin, null)).toBe(false);
    expect(canCloseList(oldList, admin)).toBe(false);
    expect(canReopenList(oldList, admin)).toBe(false);
    expect(canApproveList(oldList, admin)).toBe(false);
  });

  it('a closed list without owner can only be handled by admin', () => {
    const ownerless = { status: 'CLOSED', ownerId: null } as const;
    expect(canAddMovie(ownerless, member)).toBe(false);
    expect(canAddMovie(ownerless, admin)).toBe(true);
    expect(canApproveList(ownerless, member)).toBe(false);
  });
});
