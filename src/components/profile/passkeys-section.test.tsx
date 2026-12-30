// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-client', () => ({
  passkey: { listUserPasskeys: vi.fn(), addPasskey: vi.fn(), deletePasskey: vi.fn() },
  signOut: vi.fn(),
}));
const push = vi.fn();
const onSignedOut = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { passkey, signOut } from '@/lib/auth-client';
import { toast } from 'sonner';
import { PasskeysSection } from './passkeys-section';

const list = vi.mocked(passkey.listUserPasskeys);
const add = vi.mocked(passkey.addPasskey);
const remove = vi.mocked(passkey.deletePasskey);

const listed = (...passkeys: { id: string; name: string }[]) =>
  ({
    data: passkeys.map((entry) => ({ ...entry, createdAt: new Date('2026-12-30T15:00:00Z') })),
    error: null,
  }) as never;
const failed = (code: string) => ({ data: null, error: { code, status: 400 } }) as never;
const done = { data: {}, error: null } as never;

const addButton = () => screen.getByRole('button', { name: 'Agregar este dispositivo' });

beforeEach(() => {
  vi.stubGlobal('PublicKeyCredential', {});
  list.mockResolvedValue(listed());
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('PasskeysSection', () => {
  it('lists each passkey with its device and date', async () => {
    list.mockResolvedValue(listed({ id: 'p1', name: 'Android' }));
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    expect(await screen.findByText('Android')).toBeInTheDocument();
    expect(screen.getByText('Agregada el 30 de diciembre de 2026')).toBeInTheDocument();
  });

  it('says so when there is none', async () => {
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    expect(await screen.findByText('Todavía no agregaste ninguna.')).toBeInTheDocument();
  });

  it('can retry a list that failed', async () => {
    list.mockResolvedValueOnce(failed('X'));
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    expect(await screen.findByText('No pudimos cargar tus huellas.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Todavía no agregaste ninguna.')).toBeInTheDocument();
  });

  it('adds this device and reloads the list', async () => {
    add.mockResolvedValue(done);
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    await screen.findByText('Todavía no agregaste ninguna.');
    list.mockResolvedValue(listed({ id: 'p1', name: 'Dispositivo' }));
    fireEvent.click(addButton());
    expect(await screen.findByText('Dispositivo')).toBeInTheDocument();
    expect(add).toHaveBeenCalledWith({ context: 'Dispositivo' });
    expect(toast.success).toHaveBeenCalledWith('Listo, ya podés entrar con tu huella.');
  });

  it('says when this device is already added', async () => {
    add.mockResolvedValue(failed('ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'));
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Este dispositivo ya está agregado.')
    );
  });

  it('says nothing when the prompt is cancelled', async () => {
    add.mockResolvedValue(failed('ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY'));
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    fireEvent.click(addButton());
    await waitFor(() => expect(add).toHaveBeenCalled());
    await waitFor(() => expect(addButton()).toBeEnabled());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('asks an old session to sign in again, signing out and closing the dialog first', async () => {
    add.mockResolvedValue(failed('SESSION_NOT_FRESH'));
    vi.mocked(signOut).mockImplementation((async (options: {
      fetchOptions: { onSuccess: () => void };
    }) => options.fetchOptions.onSuccess()) as never);
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    fireEvent.click(addButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Volver a entrar' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/sign-in'));
    expect(onSignedOut.mock.invocationCallOrder[0]).toBeLessThan(push.mock.invocationCallOrder[0]);
    // Still mounted when the member comes back: the old message is gone.
    expect(screen.queryByRole('button', { name: 'Volver a entrar' })).toBeNull();
    expect(addButton()).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('deletes only after a confirmation', async () => {
    list.mockResolvedValue(listed({ id: 'p1', name: 'Android' }));
    remove.mockResolvedValue(done);
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    expect(
      screen.getByText('¿Eliminar esta huella? Ya no vas a poder entrar con ella.')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(remove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    list.mockResolvedValue(listed());
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Todavía no agregaste ninguna.')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith({ id: 'p1' });
    expect(toast.success).toHaveBeenCalledWith('Huella eliminada.');
  });

  it('keeps list and delete without browser support, but not add', async () => {
    vi.unstubAllGlobals();
    list.mockResolvedValue(listed({ id: 'p1', name: 'Android' }));
    render(<PasskeysSection onSignedOut={onSignedOut} />);
    expect(await screen.findByRole('button', { name: 'Eliminar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar este dispositivo' })).toBeNull();
  });

  it('is hidden on previews', () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview');
    const { container } = render(<PasskeysSection onSignedOut={onSignedOut} />);
    expect(container).toBeEmptyDOMElement();
    expect(list).not.toHaveBeenCalled();
  });
});
