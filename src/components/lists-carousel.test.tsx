// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./ui/carousel', () => ({
  Carousel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CarouselContent: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  CarouselItem: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock('@/lib/contexts/film-slate-context', () => ({
  useFilmSlate: () => ({ triggerSlate: vi.fn() }),
}));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));

import { ListsCarousel } from './lists-carousel';

const makeLists = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `Lista ${i + 1}`,
    imgUrl: `/img-${i + 1}.jpg`,
  })) as unknown as React.ComponentProps<typeof ListsCarousel>['lists'];

describe('ListsCarousel', () => {
  it('shows dots for 8 lists or fewer', () => {
    render(<ListsCarousel lists={makeLists(8)} verified={false} />);
    expect(screen.getAllByRole('button', { name: /^Ir a lista/ })).toHaveLength(
      8
    );
    expect(screen.queryByRole('button', { name: 'Lista siguiente' })).toBeNull();
  });

  it('shows a counter and arrows for more than 8', () => {
    render(<ListsCarousel lists={makeLists(30)} verified={false} />);
    expect(screen.queryByRole('button', { name: /^Ir a lista/ })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Lista anterior' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Lista siguiente' })
    ).toBeInTheDocument();
    expect(screen.getByText('1 / 30')).toHaveAttribute('aria-live', 'polite');
  });
});
