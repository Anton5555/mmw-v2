import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getOpenBatch: vi.fn(),
  rotateBatch: vi.fn(),
  announcePendingBatches: vi.fn(),
  announceQueueEmpty: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock('@/lib/api/imdb-lta-batches', () => ({
  getOpenBatch: mocks.getOpenBatch,
  rotateBatch: mocks.rotateBatch,
  announcePendingBatches: mocks.announcePendingBatches,
  announceQueueEmpty: mocks.announceQueueEmpty,
}));

import { rotateBatchNowAction } from './rotate-batch';

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
  mocks.getOpenBatch.mockResolvedValue(null);
  mocks.rotateBatch.mockResolvedValue({ queueEmpty: true, closedBatchId: 4 });
  mocks.announcePendingBatches.mockResolvedValue({ announced: 1, errors: [] });
  mocks.announceQueueEmpty.mockResolvedValue(undefined);
});

describe('rotateBatchNowAction', () => {
  it('rejects non-admins', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u', role: 'user' } });
    await expect(rotateBatchNowAction()).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.rotateBatch).not.toHaveBeenCalled();
  });

  it('says the lote closed when only the queue-empty Telegram post failed', async () => {
    mocks.announceQueueEmpty.mockRejectedValue(new Error('chat not found'));
    await expect(rotateBatchNowAction()).resolves.toEqual({
      ok: false,
      error: 'Lote cerrado, pero el aviso de Telegram falló: chat not found',
    });
  });

  it('gives the fallback for an unexpected failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.rotateBatch.mockRejectedValue(new Error('db down'));
    await expect(rotateBatchNowAction()).resolves.toEqual({
      ok: false,
      error: 'No se pudo rotar el lote',
    });
  });

  it('reports announce errors from Telegram', async () => {
    mocks.rotateBatch.mockResolvedValue({ queueEmpty: false, closedBatchId: null });
    mocks.announcePendingBatches.mockResolvedValue({
      announced: 0,
      errors: ['batch #3: chat not found'],
    });
    const result = await rotateBatchNowAction();
    expect(result).toMatchObject({ ok: false });
    expect(result.ok === false && result.error).toContain(
      'Lote rotado pero Telegram falló: batch #3: chat not found'
    );
  });
});
