import { revalidatePath, updateTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  submitRating: vi.fn(),
  after: vi.fn((callback: () => void) => {
    callback();
  }),
  notifyBatchAllRatedIfDone: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('next/server', () => ({ after: mocks.after }));
vi.mock('@/lib/api/imdb-lta', () => ({ submitRating: mocks.submitRating }));
vi.mock('@/lib/api/imdb-lta-notifications', () => ({
  notifyBatchAllRatedIfDone: mocks.notifyBatchAllRatedIfDone,
}));

import { submitRatingAction } from './submit-rating';

describe('submitRatingAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.after.mockImplementation((callback: () => void) => {
      callback();
    });
    mocks.notifyBatchAllRatedIfDone.mockResolvedValue(undefined);
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(submitRatingAction(1, 5)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.submitRating).not.toHaveBeenCalled();
  });

  it.each([
    [1, 11],
    [1, -1],
    [1, 7.5],
    [0, 5],
  ])('validates input before calling the API (movieId=%d, score=%d)', async (movieId, score) => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    await expect(submitRatingAction(movieId, score)).resolves.toMatchObject({ ok: false });
    expect(mocks.submitRating).not.toHaveBeenCalled();
  });

  it('submits for the session user and revalidates the IMDB LTA pages', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    mocks.submitRating.mockResolvedValue({ id: 1, movieId: 3, score: 9 });

    await expect(submitRatingAction(3, 9)).resolves.toEqual({
      ok: true,
      id: 1,
      movieId: 3,
      score: 9,
    });
    expect(mocks.submitRating).toHaveBeenCalledWith('u1', 3, 9);
    expect(mocks.after).toHaveBeenCalledOnce();
    expect(mocks.notifyBatchAllRatedIfDone).toHaveBeenCalledWith('u1', 3);
    expect(updateTag).toHaveBeenCalledWith('seen:u1');
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta');
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/lote');
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/rate');
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/ranking');
  });
});
