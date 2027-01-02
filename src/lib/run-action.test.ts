import * as Sentry from '@sentry/nextjs';
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import { NEW_VERSION_ERROR, runAction } from './run-action';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

describe('runAction', () => {
  it('returns the success result and toasts the success text', async () => {
    const result = await runAction(
      Promise.resolve({ ok: true as const, id: 1 }),
      { success: 'Guardado' }
    );
    expect(result).toEqual({ ok: true, id: 1 });
    expect(toast.success).toHaveBeenCalledWith('Guardado');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('does not toast on success without a success text', async () => {
    await runAction(Promise.resolve({ ok: true as const }));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('toasts the error and returns null on a failure result', async () => {
    const result = await runAction(
      Promise.resolve({ ok: false as const, error: 'Ya puntuaste' })
    );
    expect(result).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('Ya puntuaste');
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('reports a rejected promise and toasts a connection message', async () => {
    const error = new Error('network');
    const result = await runAction(Promise.reject(error));
    expect(result).toBeNull();
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
    expect(toast.error).toHaveBeenCalledWith('No se pudo conectar. Probá de nuevo.');
  });

  it('offers a reload when the page is from an older deploy', async () => {
    const error = new UnrecognizedActionError('not found');
    const result = await runAction(Promise.reject(error));
    expect(result).toBeNull();
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      NEW_VERSION_ERROR,
      expect.objectContaining({
        duration: Number.POSITIVE_INFINITY,
        action: expect.objectContaining({ label: 'Recargar' }),
      })
    );
  });
});
