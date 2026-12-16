// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MovieWatchProvidersView } from '@/lib/api/watch-providers';
import { WatchProvidersSection } from './watch-providers-section';

const p = (id: number, name: string) => ({ id, name, logoPath: `/${id}.jpg` });

const view = (
  providers: Partial<MovieWatchProvidersView['providers']>,
  myProviderIds: number[]
): MovieWatchProvidersView => ({
  country: 'AR',
  link: 'https://example.com',
  providers: { flatrate: [], free: [], ads: [], rent: [], ...providers },
  myProviderIds,
});

const group = (label: string) =>
  screen.getByText(label).parentElement as HTMLElement;

describe('WatchProvidersSection', () => {
  it('puts the member services first with a ring, then a divider and dimmed others', () => {
    render(
      <WatchProvidersSection
        watchProviders={view(
          { flatrate: [p(8, 'Netflix'), p(11, 'MUBI'), p(2, 'Apple TV')] },
          [11]
        )}
      />
    );

    const g = group('Suscripción');
    const items = [...g.querySelectorAll('li')];
    // MUBI, divider, Netflix, Apple TV
    expect(items).toHaveLength(4);
    const mine = screen.getByTitle('En tus servicios: MUBI');
    expect(mine.className).toContain('ring-yellow-500');
    expect(items[0].contains(mine)).toBe(true);
    expect(items[1].getAttribute('data-testid')).toBe('watch-divider');
    expect(items[2].className).toContain('opacity-60');
    expect(items[3].className).toContain('opacity-60');
    expect(screen.getByTitle('Netflix').className).not.toContain('ring-2');
  });

  it('shows no divider or dimming in a group with only one part', () => {
    render(
      <WatchProvidersSection
        watchProviders={view(
          { flatrate: [p(11, 'MUBI')], free: [p(8, 'Netflix')] },
          [11]
        )}
      />
    );

    expect(group('Suscripción').querySelector('[data-testid="watch-divider"]')).toBeNull();
    const free = group('Gratis');
    expect(free.querySelector('[data-testid="watch-divider"]')).toBeNull();
    expect(free.querySelector('.opacity-60')).toBeNull();
  });

  it('highlights rent too', () => {
    render(
      <WatchProvidersSection
        watchProviders={view({ rent: [p(8, 'Netflix'), p(2, 'Apple TV')] }, [2])}
      />
    );
    const items = [...group('Alquiler').querySelectorAll('li')];
    expect(items[0].querySelector('img')?.getAttribute('title')).toBe(
      'En tus servicios: Apple TV'
    );
    expect(items[1].getAttribute('data-testid')).toBe('watch-divider');
  });

  it('looks unchanged with no picked services', () => {
    render(
      <WatchProvidersSection
        watchProviders={view({ flatrate: [p(8, 'Netflix'), p(11, 'MUBI')] }, [])}
      />
    );
    const g = group('Suscripción');
    expect(g.querySelectorAll('li')).toHaveLength(2);
    expect(g.querySelector('.opacity-60')).toBeNull();
    expect(g.querySelector('.ring-yellow-500')).toBeNull();
    expect(screen.getByText('Datos de JustWatch')).toBeTruthy();
    expect(screen.getByText('Ver todas las opciones')).toBeTruthy();
  });
});
