// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/home' }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('./nav-user', () => ({ NavUser: () => null }));
vi.mock('@/components/movie/movie-search-palette', () => ({
  useOpenMovieSearch: () => () => {},
  isMac: () => false,
}));

import { TopNav } from './top-nav';
import { navItems } from '@/lib/nav-items';

describe('TopNav search hint', () => {
  it('renders the Buscar… pill with the Ctrl K badge', () => {
    render(<TopNav user={{ id: 'u1' } as never} />);
    expect(screen.getByText('Buscar…')).toBeTruthy();
    expect(screen.getByText('Ctrl K').tagName).toBe('KBD');
    expect(screen.getAllByLabelText('Buscar (Ctrl+K)')).toHaveLength(2);
  });
});

describe('TopNav links', () => {
  it('desktop nav starts with ¿Qué veo?', () => {
    expect(navItems[0]).toEqual({ title: '¿Qué veo?', url: '/que-veo' });
    render(<TopNav user={{ id: 'u1' } as never} />);
    expect(screen.getAllByRole('link', { name: '¿Qué veo?' })[0].getAttribute('href')).toBe('/que-veo');
    expect(screen.queryByLabelText('Abrir menú')).toBeNull();
  });
});
