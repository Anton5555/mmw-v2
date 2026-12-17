import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findPending: vi.fn(),
  findBatchMovies: vi.fn(),
  updateBatch: vi.fn(),
  sendMessage: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    imdbLtaBatch: { findMany: mocks.findPending, update: mocks.updateBatch },
    imdbLtaBatchMovie: { findMany: mocks.findBatchMovies },
  },
}));
vi.mock('@/lib/utils/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/telegram')>()),
  sendTelegramMessage: mocks.sendMessage,
  getLtaTelegramChatId: () => 'chat',
}));

import { announcePendingBatches } from './imdb-lta-batches';

const closedBatch = { id: 1, number: 3, status: 'CLOSED' };
const oneRow = [
  {
    position: 1,
    movie: {
      id: 9,
      title: 'Heat',
      releaseDate: new Date('1995-12-15'),
      imdbLtaRatings: [{ score: 8 }],
    },
  },
];

beforeEach(() => {
  mocks.findPending.mockResolvedValue([closedBatch]);
  mocks.findBatchMovies.mockResolvedValue(oneRow);
  mocks.updateBatch.mockResolvedValue({});
});

describe('announcePendingBatches', () => {
  it('reports a failed Telegram send in errors, with only its detail', async () => {
    mocks.sendMessage.mockRejectedValue(new Error('chat not found'));
    await expect(announcePendingBatches()).resolves.toEqual({
      announced: 0,
      errors: ['batch #3: chat not found'],
    });
    expect(mocks.updateBatch).not.toHaveBeenCalled();
  });

  it('rethrows a non-Telegram failure instead of putting it in errors', async () => {
    mocks.findBatchMovies.mockRejectedValue(new Error('connection refused'));
    await expect(announcePendingBatches()).rejects.toThrow('connection refused');
  });

  it('rethrows when saving announcedAt fails', async () => {
    mocks.sendMessage.mockResolvedValue({});
    mocks.updateBatch.mockRejectedValue(new Error('db down'));
    await expect(announcePendingBatches()).rejects.toThrow('db down');
  });
});
