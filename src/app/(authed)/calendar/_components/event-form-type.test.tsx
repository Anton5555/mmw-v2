// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));

vi.mock('@/lib/actions/events/create-event', () => ({ createEventAction: mocks.create }));
vi.mock('@/lib/actions/events/update-event', () => ({ updateEventAction: mocks.update }));
// The real picker and select are popovers; these stand in for one choice each.
vi.mock('@/components/datetime-picker', () => ({
  DateTimePicker: ({ onChange }: { onChange: (date: Date) => void }) => (
    <button type="button" onClick={() => onChange(new Date(2027, 3, 20, 21, 0))}>
      elegir hora
    </button>
  ),
}));
vi.mock('@/components/ui/select', () => ({
  Select: ({ onValueChange }: { onValueChange: (value: string) => void }) => (
    <>
      {['BIRTHDAY', 'OTHER', 'IN_PERSON'].map((type) => (
        <button key={type} type="button" onClick={() => onValueChange(type)}>
          {type}
        </button>
      ))}
    </>
  ),
  SelectContent: () => null,
  SelectItem: () => null,
  SelectTrigger: () => null,
  SelectValue: () => null,
}));

import type { Event } from '@generated/prisma/client';
import { CreateEventSheet } from './create-event-dialog';
import { EditEventSheet } from './edit-event-dialog';

// 20 April, 21:00 in Argentina.
const PICKED = new Date('2027-04-21T00:00:00Z');
// Saved from abroad: the clock falls on the day before the stored one.
const STORED = new Date('2027-03-15T01:00:00Z');

const event = (over: Partial<Event> = {}) =>
  ({
    id: 'e1',
    title: 'Cine',
    description: '',
    type: 'OTHER',
    day: 15,
    month: 3,
    year: 2027,
    time: STORED,
    discordSync: false,
    discordEventId: null,
    ...over,
  }) as Event;

beforeEach(() => {
  mocks.create.mockReset().mockResolvedValue({ ok: true });
  mocks.update.mockReset().mockResolvedValue({ ok: true });
});

const setup = () => {
  const user = userEvent.setup();
  return (name: string) => user.click(screen.getByRole('button', { name }));
};
const saved = () => mocks.update.mock.calls[0][1];
const created = () => mocks.create.mock.calls[0][0];

async function renderCreate(selectedDate?: Date) {
  const user = userEvent.setup();
  const { rerender } = render(<CreateEventSheet open selectedDate={selectedDate} />);
  await user.type(screen.getByPlaceholderText('NOMBRA EL EVENTO...'), 'Cine');
  const click = (name: string) => user.click(screen.getByRole('button', { name }));
  return Object.assign(click, { rerender });
}

describe('create form type changes', () => {
  it('restores the picked date and time after a date-only type', async () => {
    const click = await renderCreate(new Date(2027, 2, 15));
    await click('elegir hora');
    await click('BIRTHDAY');
    await click('OTHER');
    await click('Confirmar Evento');
    expect(created()).toMatchObject({ month: 4, day: 20, year: 2027, time: PICKED });
  });

  it('saves a date-only type with no year or time', async () => {
    const click = await renderCreate(new Date(2027, 2, 15));
    await click('elegir hora');
    await click('BIRTHDAY');
    await click('Confirmar Evento');
    expect(created()).toMatchObject({ month: 4, day: 20, type: 'BIRTHDAY' });
    expect(created().year).toBeUndefined();
    expect(created().time).toBeUndefined();
  });

  it('invents no date when none was chosen', async () => {
    const click = await renderCreate();
    await click('BIRTHDAY');
    await click('OTHER');
    await click('Confirmar Evento');
    expect(created().year).toBeUndefined();
    expect(created().time).toBeUndefined();
  });
});

describe('edit form type changes', () => {
  it('saves a date-only type with no year or time', async () => {
    const click = setup();
    render(<EditEventSheet open event={event()} />);
    await click('BIRTHDAY');
    await click('Guardar Cambios');
    expect(saved()).toMatchObject({ type: 'BIRTHDAY', month: 3, day: 15 });
    expect(saved().year).toBeUndefined();
    expect(saved().time).toBeUndefined();
  });

  it('restores the stored year and time when nothing was picked', async () => {
    const click = setup();
    render(<EditEventSheet open event={event()} />);
    await click('BIRTHDAY');
    await click('OTHER');
    await click('Guardar Cambios');
    expect(saved()).toMatchObject({ month: 3, day: 15, year: 2027, time: STORED });
  });

  it('keeps the stored date between two types with a time', async () => {
    const click = setup();
    render(<EditEventSheet open event={event()} />);
    await click('IN_PERSON');
    await click('Guardar Cambios');
    expect(saved()).toMatchObject({ month: 3, day: 15, year: 2027, time: STORED });
  });

  it('restores the picked date and time', async () => {
    const click = setup();
    render(<EditEventSheet open event={event()} />);
    await click('elegir hora');
    await click('BIRTHDAY');
    await click('OTHER');
    await click('Guardar Cambios');
    expect(saved()).toMatchObject({ month: 4, day: 20, year: 2027, time: PICKED });
  });

  it('gives a stored birthday the date the picker shows, with no chosen time', async () => {
    const click = setup();
    render(<EditEventSheet open event={event({ type: 'BIRTHDAY', year: null, time: null })} />);
    await click('OTHER');
    await click('Guardar Cambios');
    const year = new Date().getFullYear();
    expect(saved()).toMatchObject({
      month: 3,
      day: 15,
      year,
      time: new Date(`${year}-03-15T03:00:00Z`),
    });
  });
});

describe('reopening a form forgets the picked date', () => {
  it('edit: restores the next event as stored', async () => {
    const click = setup();
    const { rerender } = render(<EditEventSheet open event={event()} />);
    await click('elegir hora');
    rerender(<EditEventSheet open={false} event={event()} />);
    const time = new Date('2027-05-02T22:00:00Z');
    rerender(<EditEventSheet open event={event({ id: 'e2', month: 5, day: 2, time })} />);
    await click('BIRTHDAY');
    await click('OTHER');
    await click('Guardar Cambios');
    expect(saved()).toMatchObject({ month: 5, day: 2, year: 2027, time });
  });

  it('create: restores the newly selected date', async () => {
    const click = await renderCreate(new Date(2027, 2, 15));
    await click('elegir hora');
    const next = <CreateEventSheet open selectedDate={new Date(2027, 4, 2)} />;
    click.rerender(<CreateEventSheet open={false} />);
    click.rerender(next);
    await userEvent.type(screen.getByPlaceholderText('NOMBRA EL EVENTO...'), 'Cine');
    await click('BIRTHDAY');
    await click('OTHER');
    await click('Confirmar Evento');
    expect(created()).toMatchObject({
      month: 5,
      day: 2,
      year: 2027,
      time: new Date('2027-05-02T03:00:00Z'),
    });
  });
});
