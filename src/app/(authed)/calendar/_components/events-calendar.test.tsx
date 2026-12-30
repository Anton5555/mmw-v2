// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The module pulls in session, nuqs and the event sheets; none matter here.
vi.mock('nuqs', () => ({ useQueryStates: () => [{ month: 12, year: 2026 }, vi.fn()] }));
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: null }) }));
vi.mock('./create-event-dialog', () => ({ CreateEventSheet: () => null }));
vi.mock('./edit-event-dialog', () => ({ EditEventSheet: () => null }));
vi.mock('./delete-event-dialog', () => ({ DeleteEventDialog: () => null }));
vi.mock('./discord-actions', () => ({ DiscordActions: () => null }));
vi.mock('@/components/month-year-picker', () => ({
  MonthYearPicker: () => null,
}));

import type { Event } from '@generated/prisma/client';
import { DayContent, EventsCalendar } from './events-calendar';

// Only the zone the browser reports changes: the grid's date library keeps the
// process zone from its first use, so `process.env.TZ` cannot change mid-file.
function useMemberZone(timeZone: string) {
  const options = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    timeZone,
  });
}

const makeEvent = (id: number, title: string) =>
  ({ id, title, type: 'MOVIE_NIGHT' }) as unknown as Event;

const renderDay = (events: Event[]) =>
  render(
    <DayContent
      dayProps={{ modifiers: {} as never, date: new Date(2026, 11, 17) }}
      events={events}
    />
  );

describe('DayContent', () => {
  it('renders event titles for md and up, at most two plus "+N más"', () => {
    const { container } = renderDay([
      makeEvent(1, 'Cumple Lucho'),
      makeEvent(2, 'Cine'),
      makeEvent(3, 'Cena'),
    ]);
    const titles = container.querySelector('ul')!;
    expect(titles.className).toContain('md:flex');
    expect(titles.className).toContain('hidden');
    expect(screen.getByText('Cumple Lucho')).toBeInTheDocument();
    expect(screen.getByText('Cine')).toBeInTheDocument();
    expect(screen.queryByText('Cena')).toBeNull();
    expect(screen.getByText('+1 más')).toBeInTheDocument();
  });
});

describe('day popover times', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const openDay = async (time: string) => {
    const event = {
      id: 'e1',
      title: 'Cena',
      type: 'IN_PERSON',
      day: 17,
      month: 12,
      year: 2026,
      time: new Date(time),
    } as unknown as Event;
    const user = userEvent.setup();
    render(<EventsCalendar events={[{ ...event, discordUrl: null }]} />);
    await user.click(screen.getByTitle('Cena'));
    return screen.getByRole('dialog');
  };

  it('shows the Argentina clock in Argentina', async () => {
    useMemberZone('America/Argentina/Buenos_Aires');
    expect(await openDay('2026-12-18T00:00:00Z')).toHaveTextContent('21:00');
    expect(screen.queryByText(/tu hora/)).toBeNull();
  });

  it('shows a member abroad their time', async () => {
    useMemberZone('Europe/Madrid');
    expect(await openDay('2026-12-18T00:00:00Z')).toHaveTextContent(
      '01:00 hs del 18 dic (tu hora)'
    );
  });

  it('converts the stored instant of a dated event saved on a mismatched day', async () => {
    useMemberZone('Europe/Madrid');
    // Day 17, but 16 December at 22:00 in Argentina.
    expect(await openDay('2026-12-17T01:00:00Z')).toHaveTextContent(
      '02:00 hs del 17 dic (tu hora)'
    );
  });

  it('shows no time for 00:00 Argentina', async () => {
    useMemberZone('Europe/Madrid');
    expect(await openDay('2026-12-17T03:00:00Z')).not.toHaveTextContent(/\d\d:\d\d/);
  });
});
