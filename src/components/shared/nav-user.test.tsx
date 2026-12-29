// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ offline: false, toastError: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth-client', () => ({ signOut: vi.fn() }));
// The factory runs again after it throws, like a chunk that downloads on retry.
vi.mock('../profile-form', () => {
  if (mocks.offline) throw new Error('chunk failed');
  return {
    default: ({ open }: { open: boolean }) => (
      <div data-testid="profile-form">{open ? 'abierto' : 'cerrado'}</div>
    ),
  };
});

import { CONNECTION_ERROR } from '@/lib/run-action';
import { NavUser } from './nav-user';

const user = {
  id: 'u1',
  name: 'Lucho',
  email: 'lucho@mmw.test',
} as React.ComponentProps<typeof NavUser>['user'];

const chooseSettings = async () => {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Cuenta de Lucho' }), {
    key: 'Enter',
  });
  // Let the preload finish: Vitest hands the real module to a second import
  // of a mocked one while the first is still loading.
  await vi.dynamicImportSettled();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Ajustes' }));
};

describe('NavUser', () => {
  // One test: once the mocked module loads it stays loaded, so the failure has
  // to come first.
  it('loads the profile dialog only when "Ajustes" is chosen, and toasts a failed download', async () => {
    mocks.offline = true;
    render(<NavUser user={user} />);

    await chooseSettings();
    await vi.waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(screen.queryByTestId('profile-form')).toBeNull();

    mocks.offline = false;
    await chooseSettings();

    expect(await screen.findByTestId('profile-form')).toHaveTextContent(
      'abierto'
    );
  });
});
