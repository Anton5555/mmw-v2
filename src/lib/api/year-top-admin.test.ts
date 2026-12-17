import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLatestSeason: vi.fn(),
  listSubmissionStatus: vi.fn(),
}));

vi.mock('@/lib/api/year-top-submission', () => ({
  getLatestSeason: mocks.getLatestSeason,
  listSubmissionStatus: mocks.listSubmissionStatus,
}));

import { loadYearTopsAdmin } from './year-top-admin';

describe('loadYearTopsAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLatestSeason.mockResolvedValue({
      year: 2026,
      status: 'OPEN',
      closesAt: null,
    });
    mocks.listSubmissionStatus.mockResolvedValue([]);
  });

  it('signals a missing session without reading anything', async () => {
    expect(await loadYearTopsAdmin(null)).toEqual({ access: 'no-session' });
    expect(mocks.getLatestSeason).not.toHaveBeenCalled();
    expect(mocks.listSubmissionStatus).not.toHaveBeenCalled();
  });

  it.each(['member', undefined, null, 'ADMIN'])(
    'denies role %s and reads nothing',
    async (role) => {
      const result = await loadYearTopsAdmin({ user: { role } });
      expect(result).toEqual({ access: 'forbidden' });
      expect(mocks.getLatestSeason).not.toHaveBeenCalled();
      expect(mocks.listSubmissionStatus).not.toHaveBeenCalled();
    },
  );

  it('loads the season and submissions for an admin', async () => {
    mocks.listSubmissionStatus.mockResolvedValue([{ userId: 'u1' }]);
    const result = await loadYearTopsAdmin({ user: { role: 'admin' } });
    expect(result).toEqual({
      access: 'ok',
      season: { year: 2026, status: 'OPEN', closesAt: null },
      submissions: [{ userId: 'u1' }],
    });
    expect(mocks.listSubmissionStatus).toHaveBeenCalledWith(2026);
  });

  it('skips submissions for a published season or no season', async () => {
    mocks.getLatestSeason.mockResolvedValue({
      year: 2025,
      status: 'PUBLISHED',
      closesAt: null,
    });
    const published = await loadYearTopsAdmin({ user: { role: 'admin' } });
    expect(published).toMatchObject({ access: 'ok', submissions: [] });
    mocks.getLatestSeason.mockResolvedValue(null);
    const none = await loadYearTopsAdmin({ user: { role: 'admin' } });
    expect(none).toMatchObject({ access: 'ok', season: null, submissions: [] });
    expect(mocks.listSubmissionStatus).not.toHaveBeenCalled();
  });
});
