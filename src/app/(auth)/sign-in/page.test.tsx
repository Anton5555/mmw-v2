// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-client', () => ({
  signIn: { email: vi.fn(), social: vi.fn() },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

import { signIn } from '@/lib/auth-client';
import SignIn from './page';

// Radix Checkbox measures itself; jsdom has no ResizeObserver
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(signIn.email).mockClear();
});

function fillAndSubmit(email = 'ana@example.com') {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Contraseña'), {
    target: { value: 'supersecret' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('SignIn', () => {
  it('offers Google sign-in outside previews', () => {
    render(<SignIn />);
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument();
  });

  it('hides Google sign-in on previews', () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview');
    render(<SignIn />);
    expect(screen.queryByRole('button', { name: 'Continuar con Google' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('keeps the session by default', async () => {
    render(<SignIn />);
    fillAndSubmit();
    await waitFor(() => expect(signIn.email).toHaveBeenCalled());
    expect(signIn.email).toHaveBeenCalledWith(
      expect.objectContaining({ rememberMe: true })
    );
  });

  it('asks for a short session when the box is unticked through its label', async () => {
    render(<SignIn />);
    fireEvent.click(screen.getByText('Mantener la sesión iniciada'));
    fillAndSubmit();
    await waitFor(() => expect(signIn.email).toHaveBeenCalled());
    expect(signIn.email).toHaveBeenCalledWith(
      expect.objectContaining({ rememberMe: false })
    );
  });

  it('shows the Spanish message for a malformed email', async () => {
    render(<SignIn />);
    fillAndSubmit('nope');
    expect(await screen.findByText('Ingresa un email válido')).toBeInTheDocument();
    expect(signIn.email).not.toHaveBeenCalled();
  });
});
