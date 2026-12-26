// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MembersGrid } from './members-grid';

const members = [
  { id: '1', name: 'José Pérez', slug: 'jose-perez', image: null },
  { id: '2', name: 'Ana', slug: null, image: null },
];

describe('MembersGrid', () => {
  it('filters by name ignoring case and accents', () => {
    render(<MembersGrid members={members} />);
    fireEvent.change(screen.getByLabelText('Buscar miembro'), {
      target: { value: 'JOSE' },
    });
    expect(screen.getByText('José Pérez')).toBeTruthy();
    expect(screen.queryByText('Ana')).toBeNull();
  });
});
