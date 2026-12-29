import { ARGENTINA_TIME_ZONE, getArgentinaDateKey } from './daily-recommendation';

const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: ARGENTINA_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 00:00 Argentina time means the member picked a day and no time. */
export function hasChosenTime(time: Date | null | undefined): time is Date {
  return !!time && clockFormat.format(time) !== '00:00';
}

/** `time` falls on today or a later day, in Argentina. */
export function isTodayOrLater(time: Date, now = new Date()): boolean {
  return getArgentinaDateKey(time) >= getArgentinaDateKey(now);
}

/**
 * The date (YYYY-MM-DD) an event next happens on, seen from `todayKey`. Dated
 * events keep their date; yearly ones move to next year once it has passed. A
 * day the month does not have (29 February) becomes the month's last day.
 */
export function getNextOccurrenceKey(
  { day, month, year }: { day: number; month: number; year: number | null },
  todayKey: string
): string {
  const keyIn = (inYear: number) => {
    const lastDay = new Date(Date.UTC(inYear, month, 0)).getUTCDate();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${inYear}-${pad(month)}-${pad(Math.min(day, lastDay))}`;
  };

  if (year) return keyIn(year);

  const thisYear = Number(todayKey.slice(0, 4));
  const key = keyIn(thisYear);
  return key >= todayKey ? key : keyIn(thisYear + 1);
}
