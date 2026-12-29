// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth-client', () => ({ signOut: vi.fn() }));
vi.mock('../profile-form', () => ({
  default: ({ open }: { open: boolean }) => (
    <div data-testid="profile-form">{open ? 'abierto' : 'cerrado'}</div>
  ),
}));

import { NavUser } from './nav-user';

const user = {
  id: 'u1',
  name: 'Lucho',
  email: 'lucho@mmw.test',
} as React.ComponentProps<typeof NavUser>['user'];

describe('NavUser', () => {
  it('loads the profile dialog only when "Ajustes" is chosen', async () => {
    render(<NavUser user={user} />);
    expect(screen.queryByTestId('profile-form')).toBeNull();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Cuenta' }), {
      key: 'Enter',
    });
    // Let the preload finish: Vitest hands the real module to a second import
    // of a mocked one while the first is still loading.
    await vi.dynamicImportSettled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ajustes' }));

    expect(await screen.findByTestId('profile-form')).toHaveTextContent(
      'abierto'
    );
  });
});
