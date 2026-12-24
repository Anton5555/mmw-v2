// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The module pulls in session, nuqs and the event sheets; none matter here.
vi.mock('nuqs', () => ({ useQueryStates: () => [{}, vi.fn()] }));
vi.mock('@/lib/auth-client', () => ({ useSession: () => ({ data: null }) }));
vi.mock('./create-event-dialog', () => ({ CreateEventSheet: () => null }));
vi.mock('./edit-event-dialog', () => ({ EditEventSheet: () => null }));
vi.mock('./delete-event-dialog', () => ({ DeleteEventDialog: () => null }));
vi.mock('./discord-actions', () => ({ DiscordActions: () => null }));
vi.mock('@/components/month-year-picker', () => ({
  MonthYearPicker: () => null,
}));

import type { Event } from '@generated/prisma/client';
import { DayContent } from './events-calendar';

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

  it('keeps labelled coloured bars below md', () => {
    renderDay([makeEvent(1, 'Cumple Lucho')]);
    const bar = screen.getByRole('img', { name: 'Cumple Lucho' });
    expect(bar.className).toContain('h-1');
    expect(bar.parentElement!.className).toContain('md:hidden');
  });
});
