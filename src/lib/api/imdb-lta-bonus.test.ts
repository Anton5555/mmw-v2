import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));

import { deriveBonusWindowStatus } from './imdb-lta-bonus';

const openedAt = new Date('2026-12-01T12:00:00Z');
const endsAt = new Date('2026-12-04T12:00:00Z');

describe('deriveBonusWindowStatus', () => {
  it('is inactive before any open', () => {
    expect(
      deriveBonusWindowStatus({
        bonusNominationOpenedAt: null,
        bonusNominationEndsAt: null,
        bonusNominationClosedAt: null,
      })
    ).toBe('inactive');
  });

  it('is open up to and including endsAt', () => {
    const config = {
      bonusNominationOpenedAt: openedAt,
      bonusNominationEndsAt: endsAt,
      bonusNominationClosedAt: null,
    };
    expect(deriveBonusWindowStatus(config, openedAt)).toBe('open');
    expect(deriveBonusWindowStatus(config, endsAt)).toBe('open');
  });

  it('is expired after endsAt while nobody closed it', () => {
    expect(
      deriveBonusWindowStatus(
        {
          bonusNominationOpenedAt: openedAt,
          bonusNominationEndsAt: endsAt,
          bonusNominationClosedAt: null,
        },
        new Date(endsAt.getTime() + 1)
      )
    ).toBe('expired');
  });

  it('is closed once closedAt is set, before or after the deadline', () => {
    const config = {
      bonusNominationOpenedAt: openedAt,
      bonusNominationEndsAt: endsAt,
      bonusNominationClosedAt: new Date('2026-12-02T12:00:00Z'),
    };
    expect(deriveBonusWindowStatus(config, new Date('2026-12-02T13:00:00Z'))).toBe(
      'closed'
    );
    expect(deriveBonusWindowStatus(config, new Date('2026-12-10T00:00:00Z'))).toBe(
      'closed'
    );
  });
});
