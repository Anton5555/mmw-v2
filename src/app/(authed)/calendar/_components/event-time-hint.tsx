'use client';

import { useFormContext, useWatch } from 'react-hook-form';

import { useMemberZone } from '@/components/shared/member-time';
import { eventInstant, memberEventTime } from '@/lib/utils/argentina-time';
import { getArgentinaDateKey } from '@/lib/utils/daily-recommendation';
import { getNextOccurrenceKey, hasChosenTime } from '@/lib/utils/event-time';

/** A yearly event is converted on its next date, as the lists show it. */
function shownInstant(date: Parameters<typeof getNextOccurrenceKey>[0], time: Date): Date {
  const nextKey = getNextOccurrenceKey(date, getArgentinaDateKey(new Date()));
  return eventInstant({ year: date.year, time }, nextKey);
}

/** Under the picker: whose time it takes, and the same moment in the member's. */
export function EventTimeHint() {
  const { control } = useFormContext();
  const [day, month, year, time] = useWatch({
    control,
    name: ['day', 'month', 'year', 'time'],
  });
  const zone = useMemberZone();

  const own = hasChosenTime(time)
    ? memberEventTime(shownInstant({ day, month, year: year ?? null }, time), zone)
    : null;

  return (
    <div className="text-xs text-zinc-500">
      <p>Hora de Argentina</p>
      {own && <p>{own}</p>}
    </div>
  );
}
