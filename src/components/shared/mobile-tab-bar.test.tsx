// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let pathname = '/home';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

import { MobileTabBar } from './mobile-tab-bar';

describe('MobileTabBar', () => {
  beforeEach(() => {
    pathname = '/home';
  });

  it('marks the current tab with aria-current', () => {
    pathname = '/que-veo';
    render(<MobileTabBar />);
    const nav = screen.getByRole('navigation', { name: 'Secciones' });
    const current = within(nav).getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe('¿Qué veo?');
  });

  it('Más opens the sheet with Listas, Calendario, Top del Año, Oscalos and Sobre la app', () => {
    render(<MobileTabBar />);
    const more = screen.getByRole('button', { name: /^Más/ });
    expect(more.getAttribute('aria-haspopup')).toBe('dialog');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    const dialog = screen.getByRole('dialog');
    for (const title of ['Listas', 'Calendario', 'Top del Año', 'Oscalos', 'Sobre la app']) {
      expect(within(dialog).getByRole('link', { name: title })).toBeTruthy();
    }
  });

  it('Más is active on /calendar', () => {
    pathname = '/calendar';
    render(<MobileTabBar />);
    const more = screen.getByRole('button', { name: /^Más/ });
    expect(more.className).toContain('text-primary');
    const nav = screen.getByRole('navigation', { name: 'Secciones' });
    expect(within(nav).queryAllByRole('link').some((l) => l.getAttribute('aria-current') === 'page')).toBe(false);
  });
});
