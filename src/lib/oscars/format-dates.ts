import { ARGENTINA_TIME_ZONE } from '@/lib/utils/daily-recommendation';

// The zone is always set: these run on the server (UTC) and in the browser,
// and both must print the same text.
const ceremonyFormat = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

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

export function formatCeremony(date: Date): string {
  return `${ceremonyFormat.format(date)} (hora de Argentina)`;
}

export function formatBallotDate(date: Date): string {
  return ballotDateFormat.format(date);
}

export function formatBallotDateShort(date: Date): string {
  return ballotDateShortFormat.format(date);
}
