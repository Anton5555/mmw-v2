'use client';

import { useSyncExternalStore } from 'react';

import { formatCeremony } from '@/lib/oscars/format-dates';
import { memberEventTime } from '@/lib/utils/argentina-time';
import { ARGENTINA_TIME_ZONE } from '@/lib/utils/daily-recommendation';

const subscribeNever = () => () => {};

// V8 can report a zone it then refuses ('Etc/Unknown'), or none. Each zone is
// checked once: the snapshot runs on every render.
let reported: string | undefined;
let usable = ARGENTINA_TIME_ZONE;

function getBrowserZone(): string {
  const zone: string | undefined = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zone !== reported) {
    reported = zone;
    usable = zone && isTimeZone(zone) ? zone : ARGENTINA_TIME_ZONE;
  }
  return usable;
}

function isTimeZone(timeZone: string): boolean {
  try {
    // Formatting is what a bad zone would break.
    new Intl.DateTimeFormat('es-AR', { timeZone }).format();
    return true;
  } catch {
    return false;
  }
}

// The server does not know the member's zone, so it renders Argentina time and
// hydration matches it. The browser's zone comes in right after.
const getServerZone = () => ARGENTINA_TIME_ZONE;

export function useMemberZone(): string {
  return useSyncExternalStore(subscribeNever, getBrowserZone, getServerZone);
}

/** `argentina` is the text for a member whose date and clock match Argentina's. */
export function MemberEventTime({ date, argentina }: { date: Date; argentina: string }) {
  return memberEventTime(date, useMemberZone()) ?? argentina;
}

export function MemberCeremonyTime({ date }: { date: Date }) {
  return formatCeremony(date, useMemberZone());
}
