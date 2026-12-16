import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  openSeason: vi.fn(),
  setSeasonStatus: vi.fn(),
  publishSeason: vi.fn(),
  updateSeasonDeadline: vi.fn(),
  addPick: vi.fn(),
  removePick: vi.fn(),
  movePick: vi.fn(),
  addDraft: vi.fn(),
  removeDraft: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/year-top-submission', () => ({
  openSeason: mocks.openSeason,
  setSeasonStatus: mocks.setSeasonStatus,
  publishSeason: mocks.publishSeason,
  updateSeasonDeadline: mocks.updateSeasonDeadline,
  addPick: mocks.addPick,
  removePick: mocks.removePick,
  movePick: mocks.movePick,
  addDraft: mocks.addDraft,
  removeDraft: mocks.removeDraft,
}));

import { ListActionError } from '@/lib/lists/action-result';
import { openSeasonAction } from './open-season';
import { closeSeasonAction } from './close-season';
import { reopenSeasonAction } from './reopen-season';
import { publishSeasonAction } from './publish-season';
import { setSeasonDeadlineAction } from './set-season-deadline';
import { addYearTopPickAction } from './add-pick';
import { removeYearTopPickAction } from './remove-pick';
import { moveYearTopPickAction } from './move-pick';
import { addYearTopDraftAction } from './add-draft';
import { removeYearTopDraftAction } from './remove-draft';

const admin = { user: { id: 'a1', name: 'Admin', role: 'admin' } };
const member = { user: { id: 'u1', name: 'Ana', role: 'user' } };

beforeEach(() => {
  mocks.getSession.mockResolvedValue(member);
});

describe('admin-only season actions', () => {
  const calls = [
    ['open', () => openSeasonAction({ year: 2026 })],
    ['close', () => closeSeasonAction({ year: 2026 })],
    ['reopen', () => reopenSeasonAction({ year: 2026 })],
    ['publish', () => publishSeasonAction({ year: 2026 })],
    ['deadline', () => setSeasonDeadlineAction({ year: 2026, closesAt: null })],
  ] as const;

  it.each(calls)('%s refuses anonymous users and members', async (_name, call) => {
    mocks.getSession.mockResolvedValueOnce(null);
    expect(await call()).toMatchObject({ ok: false });
    mocks.getSession.mockResolvedValueOnce(member);
    expect(await call()).toMatchObject({ ok: false });
    expect(mocks.openSeason).not.toHaveBeenCalled();
    expect(mocks.setSeasonStatus).not.toHaveBeenCalled();
    expect(mocks.publishSeason).not.toHaveBeenCalled();
    expect(mocks.updateSeasonDeadline).not.toHaveBeenCalled();
  });

  it('close, reopen and publish are conditional on the current status', async () => {
    mocks.getSession.mockResolvedValue(admin);
    mocks.setSeasonStatus.mockResolvedValue(true);
    expect(await closeSeasonAction({ year: 2026 })).toEqual({ ok: true });
    expect(mocks.setSeasonStatus).toHaveBeenLastCalledWith({ year: 2026, from: 'OPEN', to: 'CLOSED' });
    await reopenSeasonAction({ year: 2026 });
    expect(mocks.setSeasonStatus).toHaveBeenLastCalledWith({ year: 2026, from: 'CLOSED', to: 'OPEN' });

    mocks.publishSeason.mockResolvedValue(false);
    expect(await publishSeasonAction({ year: 2026 })).toMatchObject({
      ok: false,
      error: expect.stringContaining('cambió de estado'),
    });
  });

  it('returns expected failures as { ok, error }, not thrown', async () => {
    mocks.getSession.mockResolvedValue(admin);
    mocks.openSeason.mockRejectedValue(new ListActionError('Ese año ya está abierto'));
    expect(await openSeasonAction({ year: 2026 })).toEqual({
      ok: false,
      error: 'Ese año ya está abierto',
    });
    expect(await openSeasonAction({ year: 'x' } as never)).toMatchObject({ ok: false });
  });
});

describe('member pick actions', () => {
  it('refuse anonymous users', async () => {
    mocks.getSession.mockResolvedValue(null);
    const input = { year: 2026, movieId: 1, pickType: 'TOP_10' as const };
    expect(await addYearTopPickAction(input)).toMatchObject({ ok: false });
    expect(await removeYearTopPickAction(input)).toMatchObject({ ok: false });
    expect(await moveYearTopPickAction({ ...input, direction: 'up' })).toMatchObject({ ok: false });
    expect(await addYearTopDraftAction({ year: 2026, movieId: 1 })).toMatchObject({ ok: false });
    expect(await removeYearTopDraftAction({ year: 2026, movieId: 1 })).toMatchObject({ ok: false });
    expect(mocks.addPick).not.toHaveBeenCalled();
  });

  it('always act on the session user, never on an id from the input', async () => {
    await addYearTopPickAction({
      year: 2026,
      movieId: 5,
      pickType: 'WORST_3',
      userId: 'someone-else',
    } as never);
    expect(mocks.addPick).toHaveBeenCalledWith({
      userId: 'u1',
      userName: 'Ana',
      year: 2026,
      movieId: 5,
      pickType: 'WORST_3',
    });
  });

  it('validates input and surfaces rule errors', async () => {
    expect(
      await addYearTopPickAction({ year: 2026, movieId: 5, pickType: 'NOPE' } as never)
    ).toMatchObject({ ok: false });
    mocks.addPick.mockRejectedValue(new ListActionError('Ya tenés 10 películas en el Top 10'));
    expect(await addYearTopPickAction({ year: 2026, movieId: 5, pickType: 'TOP_10' })).toEqual({
      ok: false,
      error: 'Ya tenés 10 películas en el Top 10',
    });
  });
});
