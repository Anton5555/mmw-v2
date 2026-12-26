import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  movieSeenCount: vi.fn(),
  movieSeenFindMany: vi.fn(),
  movieCount: vi.fn(),
  movieListCount: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    movieSeen: { count: mocks.movieSeenCount, findMany: mocks.movieSeenFindMany },
    movie: { count: mocks.movieCount },
    movieList: { count: mocks.movieListCount },
  },
}));

import * as movieSeen from './movie-seen';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getSeenProgress', () => {
  it('reads only MovieSeen and Movie, never an IMDB LTA table', async () => {
    mocks.movieSeenCount.mockResolvedValue(0);
    mocks.movieCount.mockResolvedValue(0);
    await movieSeen.getSeenProgress('u');
    const wheres = JSON.stringify([
      ...mocks.movieSeenCount.mock.calls,
      ...mocks.movieCount.mock.calls,
    ]);
    expect(wheres).not.toMatch(/imdbLta/i);
  });
});
