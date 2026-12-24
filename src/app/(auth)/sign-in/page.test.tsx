// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-client', () => ({
  signIn: { email: vi.fn(), social: vi.fn() },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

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
});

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
});
