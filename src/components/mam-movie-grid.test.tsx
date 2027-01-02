import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((_url: string) => {
    throw new Error('redirect');
  }),
  getMamMovies: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  useRouter: vi.fn(),
  usePathname: vi.fn(),
}));
vi.mock('@/lib/api/mam', () => ({ getMamMovies: mocks.getMamMovies }));
vi.mock('@/lib/api/movie-seen', () => ({ getSeenMovieIds: vi.fn(async () => [1]) }));
vi.mock('@/lib/get-session', () => ({
  getCurrentSession: vi.fn(async () => ({ user: { id: 'u1' } })),
}));

import { loadMamMoviesSearchParams } from '@/lib/searchParams';
import { MamMovieGrid } from './mam-movie-grid';

const render = (query: Record<string, string>) =>
  MamMovieGrid({
    searchParams: loadMamMoviesSearchParams(query),
    filters: {} as React.ComponentProps<typeof MamMovieGrid>['filters'],
    watchPrefs: null,
  });

const empty = (totalCount: number, totalPages: number) =>
  mocks.getMamMovies.mockResolvedValue({
    movies: [],
    pagination: { totalCount, totalPages, page: 3 },
  });

beforeEach(() => vi.clearAllMocks());

describe('MamMovieGrid past the last page', () => {
  it('redirects to the last page, keeping the other params', async () => {
    empty(40, 2);
    await expect(
      render({ page: '3', ocultarVistas: 'true', genre: 'Drama' })
    ).rejects.toThrow('redirect');
    const url = new URL(mocks.redirect.mock.calls[0][0], 'http://x');
    expect(url.pathname).toBe('/mam');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '2',
      ocultarVistas: 'true',
      genre: 'Drama',
    });
  });

  it('shows the empty state when there are no results at all', async () => {
    empty(0, 0);
    await render({ page: '3' });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
