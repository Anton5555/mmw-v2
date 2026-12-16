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

describe('movie-seen exports', () => {
  it('only exposes the plan functions, none taking another member as a data source of ids', () => {
    expect(Object.keys(movieSeen).sort()).toEqual([
      'getListSeenProgress',
      'getSeenMovieIds',
      'getSeenOrRatedMovieIds',
      'getSeenProgress',
    ]);
  });
});

describe('getSeenMovieIds', () => {
  it('queries only the given user', async () => {
    mocks.movieSeenFindMany.mockResolvedValue([{ movieId: 3 }, { movieId: 9 }]);
    await expect(movieSeen.getSeenMovieIds('me')).resolves.toEqual([3, 9]);
    expect(mocks.movieSeenFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'me' } })
    );
  });
});

describe('getSeenProgress', () => {
  it('exposes counts, never movie ids or titles', async () => {
    mocks.movieSeenCount.mockResolvedValue(7);
    mocks.movieCount.mockResolvedValue(100);

    const progress = await movieSeen.getSeenProgress('other-member');

    expect(Object.keys(progress).sort()).toEqual(['all', 'mam', 'mamTop']);
    expect(progress).toEqual({
      mamTop: { seen: 7, total: 100 },
      mam: { seen: 7, total: 100 },
      all: 7,
    });
    expect(JSON.stringify(progress)).not.toMatch(/title|movieId|ids/i);
    // Only count queries: no findMany of seen rows.
    expect(mocks.movieSeenFindMany).not.toHaveBeenCalled();
  });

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

describe('getListSeenProgress', () => {
  it('counts the list rows and the user seen rows of that list', async () => {
    mocks.movieSeenCount.mockResolvedValue(2);
    mocks.movieListCount.mockResolvedValue(5);
    await expect(movieSeen.getListSeenProgress('u', 4)).resolves.toEqual({
      seen: 2,
      total: 5,
    });
    expect(mocks.movieListCount).toHaveBeenCalledWith({ where: { listId: 4 } });
  });
});
