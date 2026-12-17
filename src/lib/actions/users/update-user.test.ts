import { revalidatePath, updateTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  getSession: vi.fn(),
  authUpdateUser: vi.fn(),
  headers: vi.fn(),
}));

vi.mock('@/lib/api/users', () => ({ updateUser: mocks.updateUser }));
vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession, updateUser: mocks.authUpdateUser } },
}));
vi.mock('next/headers', () => ({ headers: mocks.headers }));

import { updateUserAction } from './update-user';
import { AvatarValidationError } from '@/lib/uploads/avatar';

const profile = { name: 'Ana', image: 'https://img/ana.png' } as never;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
});

describe('updateUserAction', () => {
  it('saves the profile, syncs the auth session with the saved values, and revalidates', async () => {
    const requestHeaders = new Headers({ cookie: 'session=abc' });
    mocks.headers.mockResolvedValue(requestHeaders);
    mocks.updateUser.mockResolvedValue({ name: 'Ana (saved)', image: 'https://img/saved.png' });

    const result = await updateUserAction(profile);

    expect(mocks.updateUser).toHaveBeenCalledWith(profile);
    expect(mocks.authUpdateUser).toHaveBeenCalledWith({
      headers: requestHeaders,
      body: { name: 'Ana (saved)', image: 'https://img/saved.png' },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/');
    expect(updateTag).toHaveBeenCalledWith('members');
    expect(result).toEqual({ ok: true });
  });

  it('is not authorized without a session', async () => {
    mocks.getSession.mockResolvedValue(null);

    const result = await updateUserAction(profile);

    expect(result).toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('returns a Spanish error for an invalid country instead of throwing', async () => {
    mocks.updateUser.mockRejectedValue(new ZodError([]));

    const result = await updateUserAction(profile);

    expect(result).toEqual({ ok: false, error: 'Revisá los datos del perfil.' });
    expect(mocks.authUpdateUser).not.toHaveBeenCalled();
  });

  it('returns the Spanish avatar message for a refused image instead of the generic error', async () => {
    mocks.updateUser.mockRejectedValue(new AvatarValidationError('type'));

    const result = await updateUserAction(profile);

    expect(result).toEqual({ ok: false, error: 'La imagen tiene que ser JPG, PNG o WebP.' });
    expect(mocks.authUpdateUser).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('returns the size message for an oversized image', async () => {
    mocks.updateUser.mockRejectedValue(new AvatarValidationError('size'));

    const result = await updateUserAction(profile);

    expect(result).toEqual({ ok: false, error: 'La imagen no puede pesar más de 4 MB.' });
  });

  it('does not touch the auth session or cache when saving fails', async () => {
    mocks.updateUser.mockRejectedValue(new Error('db down'));

    const result = await updateUserAction(profile);

    expect(result).toEqual({ ok: false, error: 'No pudimos actualizar el perfil.' });
    expect(mocks.authUpdateUser).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
