import { describe, expect, it } from 'vitest';
import {
  IMDB_ID_REGEX,
  getImdbLtaNominationDeadlineTone,
  isImdbLtaNominationDeadlinePassed,
  submitRatingSchema,
} from './imdb-lta';

// Argentina is UTC-3 year-round, so 03:00Z is local midnight.
const art = (isoDate: string, time = '12:00:00') => new Date(`${isoDate}T${time}-03:00`);

describe('nomination deadline (Argentina time)', () => {
  it('is not passed during the last writable day, even late at night', () => {
    expect(isImdbLtaNominationDeadlinePassed(art('2026-11-06', '23:59:59'))).toBe(false);
  });

  it('is passed from local midnight of the next day', () => {
    expect(isImdbLtaNominationDeadlinePassed(art('2026-11-07', '00:00:00'))).toBe(true);
  });

  it('uses Argentina calendar date, not UTC (02:00Z on Nov 7 is still Nov 6 in ART)', () => {
    expect(isImdbLtaNominationDeadlinePassed(new Date('2026-11-07T02:00:00Z'))).toBe(false);
  });

  it.each([
    ['2026-10-16', 'default'],
    ['2026-10-17', 'warning'],
    ['2026-10-23', 'warning'],
    ['2026-10-24', 'urgent'],
    ['2026-11-02', 'urgent'],
    ['2026-11-06', 'urgent'],
    ['2026-11-07', 'passed'],
  ])('tone on %s is %s', (day, tone) => {
    expect(getImdbLtaNominationDeadlineTone(art(day))).toBe(tone);
  });
});

describe('IMDB_ID_REGEX', () => {
  it.each(['tt1234567', 'tt12345678'])('accepts %s', (id) => {
    expect(IMDB_ID_REGEX.test(id)).toBe(true);
  });

  it.each(['tt123456', 'tt123456789', '1234567', 'nm1234567', ' tt1234567', 'tt1234567 '])(
    'rejects %p',
    (id) => {
      expect(IMDB_ID_REGEX.test(id)).toBe(false);
    }
  );
});

describe('submitRatingSchema', () => {
  it.each([0, 5, 10])('accepts score %d', (score) => {
    expect(submitRatingSchema.safeParse({ movieId: 1, score }).success).toBe(true);
  });
});
