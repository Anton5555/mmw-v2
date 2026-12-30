// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { success: toastSuccess } }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

import { HomeNow } from './home-now';
import { VerifiedToast } from './verified-toast';

type Now = React.ComponentProps<typeof HomeNow>['now'];

const eventNow = (
  event: { time: Date | null; discordUrl: string | null },
  isToday: boolean
) =>
  ({
    kind: 'event',
    dateKey: '2026-12-29',
    isToday,
    event: { id: 'e', title: 'Noche de cine', description: null, ...event },
  }) as unknown as Now;

const originalTz = process.env.TZ;

function useZone(zone: string, offset: number) {
  process.env.TZ = zone;
  expect(new Date('2027-01-15T12:00:00Z').getTimezoneOffset()).toBe(offset);
}

function restoreZone() {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
}

describe('HomeNow', () => {
  afterEach(restoreZone);

  it('shows the lote with only the member progress', () => {
    render(
      <HomeNow
        now={{
          kind: 'lote',
          lote: {
            batchNumber: 4,
            doneCount: 1,
            total: 3,
            movies: [{ id: 1, title: 'Peli', originalTitle: 'Peli', posterUrl: '/a.jpg' }],
          },
        }}
      />
    );
    expect(screen.getByRole('heading', { name: 'Lote #4' })).toBeInTheDocument();
    expect(screen.getByText('Votaste 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByRole('link', { name: 'Votar el lote' })).toHaveAttribute(
      'href',
      '/imdb-lta/lote'
    );
  });

  it("shows a member abroad their own time and day", () => {
    useZone('Europe/Madrid', -60);
    render(
      <HomeNow
        now={eventNow({ time: new Date('2026-12-30T00:00:00Z'), discordUrl: null }, true)}
      />
    );
    expect(screen.getByText('Hoy · 01:00 hs del 30 dic (tu hora)')).toBeInTheDocument();
  });

  it('converts the stored instant of a dated event saved on a mismatched day', () => {
    useZone('Europe/Madrid', -60);
    const now = eventNow({ time: new Date('2027-03-15T01:00:00Z'), discordUrl: null }, true);
    const { event } = now as Extract<Now, { kind: 'event' }>;
    render(<HomeNow now={{ ...now, event: { ...event, year: 2027 }, dateKey: '2027-03-15' } as Now} />);
    expect(screen.getByText('Hoy · 02:00 hs del 15 mar (tu hora)')).toBeInTheDocument();
  });

  it('shows an event of today with its Argentina time and Discord link', () => {
    useZone('America/Argentina/Buenos_Aires', 180);
    render(
      <HomeNow
        now={eventNow(
          { time: new Date('2026-12-30T00:00:00Z'), discordUrl: 'https://discord.com/events/1/2' },
          true
        )}
      />
    );
    expect(screen.getByText('Hoy · 21:00 hs (hora argentina)')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Abrir en Discord' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows no time for an event without one, and links the calendar', () => {
    render(
      <HomeNow
        now={eventNow({ time: new Date('2026-12-29T03:00:00Z'), discordUrl: null }, false)}
      />
    );
    expect(screen.getByText('Mañana')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver calendario' })).toHaveAttribute(
      'href',
      '/calendar'
    );
  });

  it('shows the open list to fill, also without an image', () => {
    render(<HomeNow now={{ kind: 'list', list: { id: 7, name: 'Terror', imgUrl: '' } }} />);
    expect(screen.getByRole('heading', { name: 'Terror' })).toBeInTheDocument();
    expect(screen.getByText('Todavía no agregaste ninguna película.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Agregar películas' })).toHaveAttribute(
      'href',
      '/lists/7'
    );
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('VerifiedToast', () => {
  it('toasts only for ?verified=true', () => {
    render(<VerifiedToast />);
    render(<VerifiedToast verified="false" />);
    expect(toastSuccess).not.toHaveBeenCalled();

    render(<VerifiedToast verified="true" />);
    expect(toastSuccess).toHaveBeenCalledWith('Email verificado. ¡Disfruta de la web!', {
      description: 'Recuerda no romper nada, por favor.',
    });
  });
});
