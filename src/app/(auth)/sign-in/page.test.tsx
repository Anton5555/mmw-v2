// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-client', () => ({
  signIn: { email: vi.fn(), social: vi.fn(), passkey: vi.fn() },
}));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

import { signIn } from '@/lib/auth-client';
import { toast } from 'sonner';
import SignIn from './page';

// Radix Checkbox measures itself; jsdom has no ResizeObserver
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.mocked(signIn.email).mockClear();
  vi.mocked(signIn.passkey).mockReset();
});

/** A browser with passkeys; `autofill` is whether it can offer them in a field. */
function supportPasskeys({ autofill = false } = {}) {
  vi.stubGlobal('PublicKeyCredential', {
    isConditionalMediationAvailable: () => Promise.resolve(autofill),
  });
}

type PasskeyResult = Awaited<ReturnType<typeof signIn.passkey>>;

/** `sent`: whether a passkey reached the server before the answer. */
function answerPasskey(code: string | null, { sent = true } = {}) {
  vi.mocked(signIn.passkey).mockImplementation(async (options) => {
    if (sent) void (options?.fetchOptions?.onRequest as (() => void) | undefined)?.();
    return (
      code ? { data: null, error: { code, status: 400 } } : { data: {}, error: null }
    ) as unknown as PasskeyResult;
  });
}

const passkeyButton = () => screen.getByRole('button', { name: 'Entrar con huella' });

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

  it('offers the fingerprint button only where the browser supports passkeys', () => {
    const { unmount } = render(<SignIn />);
    expect(screen.queryByRole('button', { name: 'Entrar con huella' })).toBeNull();
    unmount();

    supportPasskeys();
    render(<SignIn />);
    expect(passkeyButton()).toBeInTheDocument();
  });

  it('hides the fingerprint button on previews', () => {
    supportPasskeys({ autofill: true });
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview');
    render(<SignIn />);
    expect(screen.queryByRole('button', { name: 'Entrar con huella' })).toBeNull();
    expect(signIn.passkey).not.toHaveBeenCalled();
  });

  it('goes home after signing in with a passkey', async () => {
    supportPasskeys();
    answerPasskey(null);
    render(<SignIn />);
    fireEvent.click(passkeyButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith('/home'));
  });

  it.each([
    ['PASSKEY_NOT_FOUND', 'Esa huella ya no está registrada. Entrá con tu email o con Google.'],
    ['CHALLENGE_NOT_FOUND', 'No pudimos entrar con tu huella. Probá de nuevo.'],
  ])('explains a refused passkey (%s)', async (code, message) => {
    supportPasskeys();
    answerPasskey(code);
    render(<SignIn />);
    fireEvent.click(passkeyButton());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(push).not.toHaveBeenCalled();
  });

  it.each(['AUTH_CANCELLED', 'ERROR_AUTHENTICATOR_GENERAL_ERROR'])(
    'reports a prompt that failed without being cancelled (%s)',
    async (code) => {
      supportPasskeys();
      answerPasskey(code, { sent: false });
      render(<SignIn />);
      fireEvent.click(passkeyButton());
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          'No pudimos entrar con tu huella. Probá de nuevo.'
        )
      );
    }
  );

  it('tries once more when another prompt aborted the button’s', async () => {
    supportPasskeys();
    answerPasskey(null);
    vi.mocked(signIn.passkey).mockResolvedValueOnce({
      data: null,
      error: { code: 'ERROR_CEREMONY_ABORTED', status: 400 },
    } as unknown as PasskeyResult);
    render(<SignIn />);
    fireEvent.click(passkeyButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith('/home'));
    expect(signIn.passkey).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each(['ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', 'ERROR_CEREMONY_ABORTED'])(
    'says nothing when the prompt is cancelled (%s)',
    async (code) => {
      supportPasskeys();
      answerPasskey(code, { sent: false });
      render(<SignIn />);
      fireEvent.click(passkeyButton());
      await waitFor(() => expect(signIn.passkey).toHaveBeenCalled());
      await waitFor(() => expect(passkeyButton()).toBeEnabled());
      // An abort is retried, once.
      expect(signIn.passkey).toHaveBeenCalledTimes(code === 'ERROR_CEREMONY_ABORTED' ? 2 : 1);
      expect(toast.error).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
    }
  );

  it('offers passkeys in the email field where the browser can', async () => {
    supportPasskeys({ autofill: true });
    answerPasskey(null);
    render(<SignIn />);
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username webauthn');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/home'));
    expect(signIn.passkey).toHaveBeenCalledWith(expect.objectContaining({ autoFill: true }));
  });

  it('keeps quiet when the autofill offer fails before a passkey is picked', async () => {
    supportPasskeys({ autofill: true });
    answerPasskey('UNKNOWN', { sent: false });
    render(<SignIn />);
    await waitFor(() => expect(signIn.passkey).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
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
