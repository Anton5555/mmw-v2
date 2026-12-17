// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MembersGrid } from './members-grid';

const members = [
  { id: '1', name: 'José Pérez', slug: 'jose-perez', image: null },
  { id: '2', name: 'Ana', slug: null, image: null },
];

describe('MembersGrid', () => {
  it('links each member to their profile', () => {
    render(<MembersGrid members={members} />);
    expect(screen.getByText('Ana').closest('a')?.getAttribute('href')).toBe(
      '/miembro/2'
    );
    expect(
      screen.getByText('José Pérez').closest('a')?.getAttribute('href')
    ).toBe('/miembro/jose-perez');
  });

  it('filters by name ignoring case and accents', () => {
    render(<MembersGrid members={members} />);
    fireEvent.change(screen.getByLabelText('Buscar miembro'), {
      target: { value: 'JOSE' },
    });
    expect(screen.getByText('José Pérez')).toBeTruthy();
    expect(screen.queryByText('Ana')).toBeNull();
  });

  it('shows the empty message', () => {
    render(<MembersGrid members={members} />);
    fireEvent.change(screen.getByLabelText('Buscar miembro'), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('No hay miembros con ese nombre.')).toBeTruthy();
  });
});
