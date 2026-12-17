import { redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError, serverAction } from './errors';

const META = { name: 'testAction', fallback: 'No se pudo guardar' };

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe('serverAction', () => {
  it('merges the returned fields with ok: true', async () => {
    const result = await serverAction(META, async () => ({ id: 3, name: 'x' }));
    expect(result).toEqual({ ok: true, id: 3, name: 'x' });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('returns an AppError message and does not log it', async () => {
    const result = await serverAction(META, async () => {
      throw new AppError('Ya puntuaste esta película');
    });
    expect(result).toEqual({ ok: false, error: 'Ya puntuaste esta película' });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('returns the Zod text and does not log it', async () => {
    const result = await serverAction(META, async () => {
      z.number().parse('nope');
      return {};
    });
    expect(result).toEqual({
      ok: false,
      error: 'Los datos enviados no son válidos',
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('returns the fallback for a plain Error and logs it once', async () => {
    const result = await serverAction(META, async () => {
      throw new Error('boom');
    });
    expect(result).toEqual({ ok: false, error: 'No se pudo guardar' });
    expect(JSON.stringify(result)).not.toContain('boom');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0]![0])).toContain('testAction');
  });

  it('rethrows Next.js control-flow errors', async () => {
    await expect(
      serverAction(META, async () => {
        redirect('/x');
      })
    ).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') });
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
