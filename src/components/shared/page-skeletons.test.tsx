// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageSkeleton, RowsSkeleton } from './page-skeletons';

describe('PageSkeleton', () => {
  it('announces loading once and hides its shapes', () => {
    const { container } = render(
      <PageSkeleton className="container" tabs headerClassName="mb-8">
        <RowsSkeleton count={2} rowClassName="h-20" poster />
      </PageSkeleton>
    );

    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Cargando…');

    const shapes = container.querySelectorAll('.skeleton-shimmer');
    expect(shapes.length).toBeGreaterThan(0);
    for (const shape of shapes) {
      expect(shape.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });
});
