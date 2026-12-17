import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  sendBatchDiscussion: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock('@/lib/api/imdb-lta-batches', () => ({
  sendBatchDiscussion: mocks.sendBatchDiscussion,
}));

import { sendBatchDiscussionAction } from './discuss-batch-movie';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'admin1', role: 'admin' } });
  mocks.sendBatchDiscussion.mockResolvedValue({
    batchNumber: 3,
    title: 'Heat',
  });
});

describe('sendBatchDiscussionAction', () => {
  it('rejects users who are not admins', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1', role: 'user' } });
    await expect(sendBatchDiscussionAction(7)).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.sendBatchDiscussion).not.toHaveBeenCalled();
  });

  it('rejects an invalid movie id', async () => {
    await expect(sendBatchDiscussionAction(Number.NaN)).resolves.toEqual({
      ok: false,
      error: 'Película inválida',
    });
    expect(mocks.sendBatchDiscussion).not.toHaveBeenCalled();
  });

  it('sends the chosen movie for admins', async () => {
    await expect(sendBatchDiscussionAction(7)).resolves.toEqual({
      ok: true,
      batchNumber: 3,
      title: 'Heat',
    });
    expect(mocks.sendBatchDiscussion).toHaveBeenCalledWith(7);
  });

  it('hides an unexpected error behind the fallback', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.sendBatchDiscussion.mockRejectedValueOnce(new Error('db exploded'));
    await expect(sendBatchDiscussionAction(7)).resolves.toEqual({
      ok: false,
      error: 'No se pudo mandar el mensaje',
    });
  });

  it('returns a known error instead of throwing', async () => {
    mocks.sendBatchDiscussion.mockRejectedValueOnce(
      new AppError('Esa película no está en el lote abierto')
    );
    await expect(sendBatchDiscussionAction(7)).resolves.toEqual({
      ok: false,
      error: 'Esa película no está en el lote abierto',
    });
  });
});
