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
