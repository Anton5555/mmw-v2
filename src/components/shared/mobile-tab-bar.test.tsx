// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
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
});
