import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));

import { deriveBonusWindowStatus } from './imdb-lta-bonus';

const openedAt = new Date('2026-12-01T12:00:00Z');
const endsAt = new Date('2026-12-04T12:00:00Z');

describe('deriveBonusWindowStatus', () => {
  it('is open up to and including endsAt', () => {
    const config = {
      bonusNominationOpenedAt: openedAt,
      bonusNominationEndsAt: endsAt,
      bonusNominationClosedAt: null,
    };
    expect(deriveBonusWindowStatus(config, openedAt)).toBe('open');
    expect(deriveBonusWindowStatus(config, endsAt)).toBe('open');
  });
});
