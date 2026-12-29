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
