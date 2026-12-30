import { ARGENTINA_TIME_ZONE } from '@/lib/utils/daily-recommendation';

// The zone is always set: these run on the server (UTC) and in the browser,
// and both must print the same text.
const ceremonyFormatIn = (timeZone: string) =>
  new Intl.DateTimeFormat('es-AR', {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

const ceremonyFormat = ceremonyFormatIn(ARGENTINA_TIME_ZONE);

const ballotDateFormat = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const ballotDateShortFormat = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** In `timeZone` only when its date or clock differ from Argentina's. */
export function formatCeremony(date: Date, timeZone = ARGENTINA_TIME_ZONE): string {
  const argentina = ceremonyFormat.format(date);
  const own = ceremonyFormatIn(timeZone).format(date);
  return own === argentina ? `${argentina} (hora de Argentina)` : `${own} (tu hora)`;
}

export function formatBallotDate(date: Date): string {
  return ballotDateFormat.format(date);
}

export function formatBallotDateShort(date: Date): string {
  return ballotDateShortFormat.format(date);
}
