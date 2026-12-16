import { describe, expect, it } from 'vitest';
import { isEditionClosed } from './edition-closed';

const NOW = new Date('2027-03-10T12:00:00Z');
const PAST = new Date('2027-03-01T00:00:00Z');
const FUTURE = new Date('2027-03-20T00:00:00Z');

describe('isEditionClosed', () => {
  it('is open while active with a future ceremony', () => {
    expect(isEditionClosed({ isActive: true, ceremonyDate: FUTURE }, NOW)).toBe(false);
  });

  it('is closed once the ceremony date has passed', () => {
    expect(isEditionClosed({ isActive: true, ceremonyDate: PAST }, NOW)).toBe(true);
  });

  it('is closed when no longer active, even without a date', () => {
    expect(isEditionClosed({ isActive: false, ceremonyDate: null }, NOW)).toBe(true);
  });

  it('is open when active without a date', () => {
    expect(isEditionClosed({ isActive: true, ceremonyDate: null }, NOW)).toBe(false);
  });
});
