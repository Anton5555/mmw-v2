import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getLists: vi.fn(),
  getUserMamParticipant: vi.fn(),
  getImdbLtaPhase: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('@/lib/api/lists', () => ({ getLists: mocks.getLists }));
vi.mock('@/lib/api/mam', () => ({
  getUserMamParticipant: mocks.getUserMamParticipant,
}));
vi.mock('@/lib/api/imdb-lta', () => ({ getImdbLtaPhase: mocks.getImdbLtaPhase }));

import { getPaletteContextAction } from './palette-context';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.getLists.mockResolvedValue([
    {
      id: 1,
      name: 'Terror',
      status: 'OPEN',
      description: 'x',
      createdBy: 'y',
      tags: 'z',
    },
  ]);
  mocks.getUserMamParticipant.mockResolvedValue(null);
  mocks.getImdbLtaPhase.mockResolvedValue('RATING_OPEN');
});

describe('getPaletteContextAction', () => {
  it('palette context requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);

    const res = await getPaletteContextAction();

    expect(res.ok).toBe(false);
    expect(mocks.getLists).not.toHaveBeenCalled();
    expect(mocks.getImdbLtaPhase).not.toHaveBeenCalled();
  });

  it('palette context never includes IMDB LTA scores, counts or batch movies', async () => {
    const res = await getPaletteContextAction();

    expect(res).toEqual({
      ok: true,
      lists: [{ id: 1, name: 'Terror', status: 'OPEN' }],
      hasMamParticipant: false,
      ltaRatingOpen: true,
    });
    expect(Object.keys(res).sort()).toEqual([
      'hasMamParticipant',
      'lists',
      'ltaRatingOpen',
      'ok',
    ]);
  });

  it('reports a MAM participant and a closed rating phase', async () => {
    mocks.getUserMamParticipant.mockResolvedValue({ id: 3 });
    mocks.getImdbLtaPhase.mockResolvedValue('RATING_CLOSED');

    const res = await getPaletteContextAction();

    expect(res).toMatchObject({
      ok: true,
      hasMamParticipant: true,
      ltaRatingOpen: false,
    });
  });

  it('returns ok: false when a query throws', async () => {
    mocks.getLists.mockRejectedValue(new Error('db down'));

    expect((await getPaletteContextAction()).ok).toBe(false);
  });
});
