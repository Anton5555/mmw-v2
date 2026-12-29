// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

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

describe('HomeNow', () => {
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

  it('shows an event of today with its Argentina time and Discord link', () => {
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
