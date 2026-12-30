// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/actions/events/create-event', () => ({ createEventAction: vi.fn() }));
vi.mock('@/lib/actions/events/update-event', () => ({ updateEventAction: vi.fn() }));
// The real picker and select are popovers; these stand in for one choice each.
vi.mock('@/components/datetime-picker', () => ({
  DateTimePicker: ({ onChange }: { onChange: (date: Date) => void }) => (
    <button type="button" onClick={() => onChange(new Date(2099, 2, 5, 20, 0))}>
      elegir hora
    </button>
  ),
}));
vi.mock('@/components/ui/select', () => ({
  Select: ({ onValueChange }: { onValueChange: (value: string) => void }) => (
    <>
      <button type="button" onClick={() => onValueChange('DISCORD')}>
        elegir discord
      </button>
      <button type="button" onClick={() => onValueChange('BIRTHDAY')}>
        elegir cumpleaños
      </button>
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

// Radix measures the checkbox; jsdom has no ResizeObserver.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

const ERROR = 'Elegí una hora futura para crearlo en Discord';
// 00:00 in Argentina: a day without a time.
const noTime = new Date('2099-03-05T03:00:00Z');

const event = {
  id: 'e1',
  title: 'Cine',
  description: '',
  type: 'DISCORD',
  month: 3,
  day: 5,
  year: 2099,
  time: noTime,
  discordSync: true,
  discordEventId: null,
} as Event;

const sheets = [
  [
    'create',
    async (user: ReturnType<typeof userEvent.setup>) => {
      render(<CreateEventSheet open selectedDate={new Date(2099, 2, 5)} discordEnabled />);
      await user.type(screen.getByPlaceholderText('NOMBRA EL EVENTO...'), 'Cine');
      await user.click(screen.getByRole('button', { name: 'elegir discord' }));
      await user.click(screen.getByRole('button', { name: 'Confirmar Evento' }));
    },
  ],
  [
    'edit',
    async (user: ReturnType<typeof userEvent.setup>) => {
      render(<EditEventSheet open event={event} discordEnabled />);
      await user.click(screen.getByRole('button', { name: 'Guardar Cambios' }));
    },
  ],
] as const;

describe.each(sheets)('%s sheet start time error', (_name, submit) => {
  it('goes away when a valid time is picked', async () => {
    const user = userEvent.setup();
    await submit(user);
    expect(await screen.findByText(ERROR)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'elegir hora' }));
    expect(screen.queryByText(ERROR)).toBeNull();
  });

  it('goes away when a time picked on a birthday is restored', async () => {
    const user = userEvent.setup();
    await submit(user);
    expect(await screen.findByText(ERROR)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'elegir cumpleaños' }));
    await user.click(screen.getByRole('button', { name: 'elegir hora' }));
    await user.click(screen.getByRole('button', { name: 'elegir discord' }));
    expect(screen.queryByText(ERROR)).toBeNull();
  });

  it('goes away when the control is unticked, and returns when ticked', async () => {
    const user = userEvent.setup();
    await submit(user);
    expect(await screen.findByText(ERROR)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Crear en Discord' }));
    expect(screen.queryByText(ERROR)).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Crear en Discord' }));
    expect(await screen.findByText(ERROR)).toBeInTheDocument();
  });
});
