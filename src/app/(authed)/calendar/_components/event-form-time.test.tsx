// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  pickerValue: undefined as Date | undefined,
}));

vi.mock('@/lib/actions/events/create-event', () => ({ createEventAction: mocks.create }));
vi.mock('@/lib/actions/events/update-event', () => ({ updateEventAction: mocks.update }));
// The real picker is a popover that works with the fields of browser-local
// dates; this stands in for a member picking 15 March at 21:00 on it.
vi.mock('@/components/datetime-picker', () => ({
  DateTimePicker: ({ value, onChange }: { value?: Date; onChange: (date: Date) => void }) => {
    mocks.pickerValue = value;
    return (
      <button type="button" onClick={() => onChange(new Date(2027, 2, 15, 21, 0))}>
        elegir hora
      </button>
    );
  },
}));

import type { Event } from '@generated/prisma/client';
import { CreateEventSheet } from './create-event-dialog';
import { EditEventSheet } from './edit-event-dialog';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

const originalTz = process.env.TZ;

function useZone(zone: string, offset: number) {
  process.env.TZ = zone;
  expect(new Date('2027-01-15T12:00:00Z').getTimezoneOffset()).toBe(offset);
}

beforeEach(() => {
  mocks.create.mockResolvedValue({ ok: true });
  mocks.update.mockResolvedValue({ ok: true });
  mocks.pickerValue = undefined;
});
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const renderCreate = async () => {
  const user = userEvent.setup();
  // What a calendar cell gives: the day at local midnight.
  render(<CreateEventSheet open selectedDate={new Date(2027, 2, 15)} />);
  await user.type(screen.getByPlaceholderText('NOMBRA EL EVENTO...'), 'Cine');
  return user;
};
const confirm = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Confirmar Evento' }));

const event = (over: Partial<Event> = {}) =>
  ({
    id: 'e1',
    title: 'Cine',
    description: '',
    type: 'OTHER',
    day: 15,
    month: 3,
    year: 2027,
    time: new Date('2027-03-16T00:00:00Z'), // 15 March, 21:00 in Argentina
    discordSync: false,
    discordEventId: null,
    ...over,
  }) as Event;

describe('event form from Madrid', () => {
  beforeEach(() => useZone('Europe/Madrid', -60));

  it('saves the picked day and hour as Argentina time, and shows them in own time', async () => {
    const user = await renderCreate();
    expect(screen.getByText('Hora de Argentina')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'elegir hora' }));
    expect(screen.getByText('01:00 hs del 16 mar (tu hora)')).toBeInTheDocument();
    await confirm(user);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        day: 15,
        month: 3,
        year: 2027,
        time: new Date('2027-03-16T00:00:00Z'),
      })
    );
  });

  it('saves a day without a time as 00:00 Argentina, with no converted time', async () => {
    const user = await renderCreate();
    expect(screen.queryByText(/tu hora/)).toBeNull();
    await confirm(user);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ day: 15, month: 3, time: new Date('2027-03-15T03:00:00Z') })
    );
  });

  it('opens a stored event on its day and Argentina clock, and saves it untouched', async () => {
    const user = userEvent.setup();
    render(<EditEventSheet open event={event()} />);
    const shown = mocks.pickerValue!;
    expect([shown.getDate(), shown.getHours(), shown.getMinutes()]).toEqual([15, 21, 0]);
    expect(screen.getByText('01:00 hs del 16 mar (tu hora)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar Cambios' }));
    expect(mocks.update).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({
        day: 15,
        month: 3,
        year: 2027,
        time: new Date('2027-03-16T00:00:00Z'),
      })
    );
  });

  it('shows the stored instant of a mismatched day, then what the member picks', async () => {
    const user = userEvent.setup();
    render(<EditEventSheet open event={event({ time: new Date('2027-03-15T01:00:00Z') })} />);
    expect(screen.getByText('02:00 hs del 15 mar (tu hora)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'elegir hora' }));
    expect(screen.getByText('01:00 hs del 16 mar (tu hora)')).toBeInTheDocument();
  });

  it('has neither label nor line for a date-only event', () => {
    render(<EditEventSheet open event={event({ type: 'BIRTHDAY', year: null, time: null })} />);
    expect(screen.queryByText('Hora de Argentina')).toBeNull();
    expect(screen.queryByText(/tu hora/)).toBeNull();
  });
});

describe('event form from Argentina', () => {
  it('has the label and no converted line', () => {
    useZone('America/Argentina/Buenos_Aires', 180);
    render(<EditEventSheet open event={event()} />);
    expect(screen.getByText('Hora de Argentina')).toBeInTheDocument();
    expect(screen.queryByText(/tu hora/)).toBeNull();
  });
});
