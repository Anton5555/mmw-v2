// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: null }) }));
vi.mock('./discord-actions', () => ({ DiscordActions: () => null }));
vi.mock('./edit-event-dialog', () => ({ EditEventSheet: () => null }));
vi.mock('./delete-event-dialog', () => ({ DeleteEventDialog: () => null }));

import type { CalendarEvent } from '@/lib/api/events';
import { NextEvents } from './next-events';

const yearly = (title: string, month: number, day: number) =>
  ({ id: title, title, month, day, year: null, time: null, type: 'OTHER' }) as CalendarEvent;

const card = (title: string) => {
  render(<NextEvents events={[yearly(title, ...dates[title])]} todayKey="2026-12-29" />);
  return screen.getByRole('listitem');
};

const originalTz = process.env.TZ;

function useZone(zone: string, offset: number) {
  process.env.TZ = zone;
  expect(new Date('2027-01-15T12:00:00Z').getTimezoneOffset()).toBe(offset);
}

function restoreZone() {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
}

const timed = (time: string) =>
  ({ ...yearly('Cena', 12, 30), year: 2026, time: new Date(time) }) as CalendarEvent;

const dates: Record<string, [month: number, day: number]> = {
  'Ciclo anual': [3, 5],
  'Ciclo de hoy': [12, 29],
  'Ciclo de enero': [1, 2],
};

describe('NextEvents', () => {
  // An unrelated clock: only the date it is given counts.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-06-15T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the date of an event that is over 60 days away, without a countdown', () => {
    const item = card('Ciclo anual');
    expect(item).toHaveTextContent('mar');
    expect(item).toHaveTextContent('05');
    expect(item).not.toHaveTextContent('En 66 días');
  });

  it('counts the days from the date it is given', () => {
    expect(card('Ciclo de hoy')).toHaveTextContent('Hoy');
  });

  it('counts into the next year', () => {
    expect(card('Ciclo de enero')).toHaveTextContent('En 4 días');
  });
});

describe('NextEvents times', () => {
  afterEach(restoreZone);

  const renderTime = (time: string) => {
    render(<NextEvents events={[timed(time)]} todayKey="2026-12-29" />);
    return screen.getByRole('listitem');
  };

  it('reads as Argentina time for a member in Argentina', () => {
    useZone('America/Argentina/Buenos_Aires', 180);
    expect(renderTime('2026-12-31T00:00:00Z')).toHaveTextContent('21:00 hs');
    expect(screen.queryByText(/tu hora/)).toBeNull();
  });

  it("shows a member abroad their time, and keeps the event's Argentina day", () => {
    useZone('Europe/Madrid', -60);
    const item = renderTime('2026-12-31T00:00:00Z');
    expect(item).toHaveTextContent('01:00 hs del 31 dic (tu hora)');
    expect(item).toHaveTextContent('Mañana');
    expect(item).toHaveTextContent('30');
    expect(item).not.toHaveTextContent('21:00');
  });

  it('shows no time for 00:00 Argentina, which means none was chosen', () => {
    useZone('Europe/Madrid', -60);
    expect(renderTime('2026-12-30T03:00:00Z')).not.toHaveTextContent(/hs|\d\d:\d\d/);
  });
});

describe('NextEvents with a day that does not match the saved time', () => {
  afterEach(restoreZone);

  it('converts the stored instant', () => {
    useZone('Europe/Madrid', -60);
    const event = { ...timed('2027-03-15T01:00:00Z'), day: 15, month: 3, year: 2027 };
    render(<NextEvents events={[event]} todayKey="2027-03-14" />);
    expect(screen.getByRole('listitem')).toHaveTextContent('02:00 hs del 15 mar (tu hora)');
  });
});
