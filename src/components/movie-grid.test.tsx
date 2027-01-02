// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadMore: vi.fn(),
  inView: true,
}));

vi.mock('@/lib/actions/lists/load-more-movies', () => ({
  loadMoreMoviesAction: mocks.loadMore,
}));
vi.mock('@/lib/actions/lists/remove-list-movie', () => ({
  removeListMovieAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/actions/movies/set-movie-seen', () => ({
  setMovieSeenAction: vi.fn(),
}));
vi.mock('@/lib/actions/movies/mark-movies-seen', () => ({
  markMoviesSeenAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('react-intersection-observer', () => ({
  useInView: () => ({ ref: vi.fn(), inView: mocks.inView }),
}));

import { MovieGrid } from './movie-grid';

const movies = [1, 2, 3].map((id) => ({
  id,
  title: `Película ${id}`,
  originalTitle: `Película ${id}`,
  originalLanguage: 'en',
  posterUrl: '',
})) as unknown as React.ComponentProps<typeof MovieGrid>['initialMovies'];

const movie = (id: number) => ({ ...movies[0], id, title: `Película ${id}` });
const page = (ids: number[], hasMore = false) => ({
  ok: true,
  movies: ids.map(movie),
  hasMore,
});

const props = {
  initialMovies: movies,
  listId: 4,
  hasMore: true,
  totalMovies: 30,
  hideSeen: true,
};

/** The titles on screen, in order. */
const shown = () => screen.getAllByRole('link').map((el) => el.textContent);

/** A load that stays pending until `finish` is called. */
const deferLoad = () => {
  let finish!: (result: unknown) => void;
  mocks.loadMore.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  return (result: unknown) => act(async () => finish(result));
};

const request = (call: number) => mocks.loadMore.mock.calls[call][0];

beforeEach(() => {
  mocks.loadMore.mockReset().mockResolvedValue(page([]));
  mocks.inView = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('MovieGrid load more', () => {
  it('sends every loaded id, hidden ones too, and no skip', async () => {
    render(<MovieGrid {...props} seenIds={[2]} />);
    await waitFor(() => expect(mocks.loadMore).toHaveBeenCalled());
    expect(request(0)).toMatchObject({ loadedIds: [1, 2, 3], hideSeen: true });
    expect(request(0)).not.toHaveProperty('skip');
    expect(screen.queryByRole('link', { name: /Película 2/ })).toBeNull();
  });

  it('has no gaps or duplicates when it answers before a mark shows', async () => {
    const first = deferLoad();
    mocks.loadMore.mockResolvedValueOnce(page([6]));
    const { rerender } = render(<MovieGrid {...props} seenIds={[]} />);
    // Queued behind the mark: the server already left the marked ones out.
    await first(page([4, 5, 3], true));
    rerender(<MovieGrid {...props} seenIds={[1, 2]} />);

    await waitFor(() => expect(mocks.loadMore).toHaveBeenCalledTimes(2));
    expect(request(1).loadedIds).toEqual([1, 2, 3, 4, 5]);
    await waitFor(() =>
      expect(shown()).toEqual(['Película 3', 'Película 4', 'Película 5', 'Película 6'])
    );
    expect(mocks.loadMore).toHaveBeenCalledTimes(2);
  });

  it('leaves a removed movie out of the next request', async () => {
    const first = deferLoad();
    render(
      <MovieGrid
        {...props}
        seenIds={[]}
        collab={{
          list: { status: 'OPEN', ownerId: 'u1' },
          viewer: { userId: 'u1', role: 'admin' },
        }}
      />
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Quitar Película 1 de la lista' })
      );
    });
    await first(page([4], true));

    await waitFor(() => expect(mocks.loadMore).toHaveBeenCalledTimes(2));
    expect(request(1).loadedIds).toEqual([2, 3, 4]);
    expect(screen.queryByRole('link', { name: /Película 1/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Película 4/ })).toBeInTheDocument();
  });

  it('stops on an empty page', async () => {
    mocks.loadMore.mockResolvedValue(page([], true));
    await act(async () => void render(<MovieGrid {...props} seenIds={[]} />));
    expect(mocks.loadMore).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a failed result', () => Promise.resolve({ ok: false, error: 'x' })],
    ['a rejected call', () => Promise.reject(new Error('network'))],
  ])('retries after %s only once the sentinel comes back', async (_name, fail) => {
    mocks.loadMore.mockImplementationOnce(fail);
    const view = await act(async () => render(<MovieGrid {...props} seenIds={[]} />));
    expect(mocks.loadMore).toHaveBeenCalledTimes(1);

    mocks.inView = false;
    await act(async () => view.rerender(<MovieGrid {...props} seenIds={[]} />));
    mocks.inView = true;
    await act(async () => view.rerender(<MovieGrid {...props} seenIds={[]} />));
    expect(mocks.loadMore).toHaveBeenCalledTimes(2);
  });
});
