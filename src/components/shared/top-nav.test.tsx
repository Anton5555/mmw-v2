// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/lists/3' }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('@/components/movie/movie-search-palette', () => ({
  isMac: () => false,
  useOpenMovieSearch: () => () => {},
}));

import { TopNav } from './top-nav';

describe('TopNav', () => {
  it('marks the current section with aria-current', () => {
    render(<TopNav account={null} />);
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    const current = within(nav)
      .getAllByRole('link')
      .filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe('Listas');
  });
});
