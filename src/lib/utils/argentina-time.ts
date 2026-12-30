import { ARGENTINA_TIME_ZONE } from './daily-recommendation';

const ARGENTINA_OFFSET_MS = 3 * 60 * 60 * 1000; // America/Argentina/Buenos_Aires: UTC-3, no DST
const LOCAL_FORMAT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Converts a `datetime-local` value entered in Argentina time to a UTC Date. */
export function argentinaLocalToUtc(local: string): Date | null {
  const match = LOCAL_FORMAT.exec(local.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const utc = new Date(Date.UTC(y, mo - 1, d, h, mi) + ARGENTINA_OFFSET_MS);
  // Reject overflowing values such as month 13 or hour 99.
  const roundTrip = utcToArgentinaLocal(utc);
  return roundTrip === local.trim() ? utc : null;
}

/** Formats a UTC Date as a `datetime-local` value in Argentina time. */
export function utcToArgentinaLocal(date: Date): string {
  return new Date(date.getTime() - ARGENTINA_OFFSET_MS).toISOString().slice(0, 16);
}

/** The HH:mm clock in Argentina. */
export function argentinaClock(date: Date): string {
  return utcToArgentinaLocal(date).slice(11);
}

/**
 * The Argentina clock of `time` on the date shown (YYYY-MM-DD). A yearly event
 * keeps the clock of a time saved on another date.
 */
export function atArgentinaClock(dateKey: string, time: Date): Date {
  return argentinaLocalToUtc(`${dateKey}T${argentinaClock(time)}`)!;
}

/**
 * The instant of an event's time, for the member's zone. A dated event keeps the
 * stored one, also when it was saved on a mismatched day; a yearly one takes its
 * clock to the date shown (YYYY-MM-DD).
 */
export function eventInstant(
  { year, time }: { year?: number | null; time: Date },
  shownKey: string
): Date {
  return year ? time : atArgentinaClock(shownKey, time);
}

/**
 * The date picker works with the fields of browser-local dates. These two hand
 * it the Argentina wall clock of an instant, and read its fields back as one.
 */
export function toPickerDate(instant: Date): Date {
  return new Date(utcToArgentinaLocal(instant));
}

export function fromPickerDate(date: Date): Date {
  const pad = (value: number) => String(value).padStart(2, '0');
  return argentinaLocalToUtc(
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
      `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )!;
}

function partsIn(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('es-AR', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)!.value;
  return {
    date: `${get('day')} ${get('month')}`,
    year: get('year'),
    clock: `${get('hour')}:${get('minute')}`,
  };
}

/**
 * The instant in the member's zone, or null when their date and clock are the
 * ones in Argentina.
 */
export function memberEventTime(instant: Date, timeZone: string): string | null {
  const own = partsIn(instant, timeZone);
  const argentina = partsIn(instant, ARGENTINA_TIME_ZONE);
  const sameDay = own.date === argentina.date && own.year === argentina.year;
  if (sameDay && own.clock === argentina.clock) return null;
  return `${own.clock} hs${sameDay ? '' : ` del ${own.date}`} (tu hora)`;
}
