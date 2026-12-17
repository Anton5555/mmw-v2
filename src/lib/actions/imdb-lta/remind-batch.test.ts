import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  remindOpenBatch: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock('@/lib/api/imdb-lta-batches', () => ({
  remindOpenBatch: mocks.remindOpenBatch,
}));

import { remindOpenBatchAction } from './remind-batch';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'admin1', role: 'admin' } });
  mocks.remindOpenBatch.mockResolvedValue({ batchNumber: 3 });
});

describe('remindOpenBatchAction', () => {
  it('rejects users who are not admins', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1', role: 'user' } });
    await expect(remindOpenBatchAction()).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.remindOpenBatch).not.toHaveBeenCalled();
  });

  it('sends the open-batch reminder for admins', async () => {
    await expect(remindOpenBatchAction()).resolves.toEqual({
      ok: true,
      batchNumber: 3,
    });
    expect(mocks.remindOpenBatch).toHaveBeenCalledOnce();
  });

  it('hides an unexpected error behind the fallback', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.remindOpenBatch.mockRejectedValueOnce(new Error('db exploded'));
    await expect(remindOpenBatchAction()).resolves.toEqual({
      ok: false,
      error: 'No se pudo mandar el recordatorio',
    });
  });

  it('returns the Telegram error instead of throwing', async () => {
    mocks.remindOpenBatch.mockRejectedValueOnce(
      new AppError('No se pudo enviar a Telegram: Telegram caído')
    );
    await expect(remindOpenBatchAction()).resolves.toEqual({
      ok: false,
      error: 'No se pudo enviar a Telegram: Telegram caído',
    });
  });
});