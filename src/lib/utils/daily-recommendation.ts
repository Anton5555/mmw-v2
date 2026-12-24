/**
 * Utility functions for calculating daily recommendations
 */

/**
 * Timezone the club lives in. A "day" for the daily recommendation is the
 * calendar date here, not in UTC.
 */
export const ARGENTINA_TIME_ZONE = 'America/Argentina/Buenos_Aires';

const argentinaDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: ARGENTINA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The calendar date (YYYY-MM-DD) in Argentina for an instant, optionally
 * shifted by whole days.
 */
export function getArgentinaDateKey(date: Date, offsetDays = 0): string {
  const key = argentinaDateFormat.format(date); // YYYY-MM-DD
  if (offsetDays === 0) return key;
  const shifted = dateKeyToUTCDate(key);
  shifted.setUTCDate(shifted.getUTCDate() + offsetDays);
  return shifted.toISOString().split('T')[0];
}

/**
 * UTC midnight of a YYYY-MM-DD key. This is how DailyRecommendation.date is stored.
 */
export function dateKeyToUTCDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

/**
 * Convert a date key (YYYY-MM-DD) to a numeric seed for deterministic selection
 */
export function getDateSeed(dateKey: string): number {
  // Simple hash: sum of char codes
  return dateKey.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
}

/**
 * Determine the content type for a given day based on the seed
 * Uses modulo-based rotation: 0 = movie, 1 = list, 2 = participant
 */
export function getDailyContentType(seed: number): 'movie' | 'list' | 'participant' {
  const typeIndex = seed % 3;
  switch (typeIndex) {
    case 0:
      return 'movie';
    case 1:
      return 'list';
    case 2:
      return 'participant';
    default:
      return 'movie'; // fallback
  }
}

/**
 * Deterministically select an item from an array using a seed
 */
export function selectFromArray<T>(array: T[], seed: number): T {
  if (array.length === 0) {
    throw new Error('Cannot select from empty array');
  }
  const index = seed % array.length;
  return array[index];
}
