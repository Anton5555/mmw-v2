import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { releaseYear } from './release-year';

describe('releaseYear', () => {
  // West of UTC, where midnight UTC of 1 January is still the year before.
  beforeEach(() => {
    vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads the year in UTC, not in the time zone of the machine', () => {
    const date = new Date('2000-01-01');
    // The time zone above is really in effect.
    expect(date.getFullYear()).toBe(1999);

    expect(releaseYear(date)).toBe(2000);
    expect(releaseYear('2000-01-01')).toBe(2000);
    expect(releaseYear('2000-01-01T00:00:00.000Z')).toBe(2000);
  });

  it('is null when there is no date or it is not valid', () => {
    expect(releaseYear(null)).toBeNull();
    expect(releaseYear(undefined)).toBeNull();
    expect(releaseYear('')).toBeNull();
    expect(releaseYear('not a date')).toBeNull();
    expect(releaseYear(new Date('not a date'))).toBeNull();
  });
});
