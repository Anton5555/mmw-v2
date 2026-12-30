// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  setMovieSeen: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/lib/actions/movies/set-movie-seen', () => ({
  setMovieSeenAction: mocks.setMovieSeen,
}));
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }));
vi.mock('@/hooks/use-mobile', () => ({ useIsTouch: () => false }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ fill: _fill, loader: _loader, alt, ...props }: Record<string, unknown>) => (
    <img alt={String(alt ?? '')} {...props} />
  ),
}));

import { MamMovieCard } from './mam-movie-card';
import {
  MovieSheetProvider,
  useMovieSheet,
} from '@/components/movie/movie-sheet-context';
import type { MamMovieWithPicks } from '@/lib/validations/mam';

const movie = {
  id: 7,
  title: 'Metropolis',
  originalTitle: 'Metropolis',
  originalLanguage: 'de',
  releaseDate: new Date('1927-01-10'),
  letterboxdUrl: '',
  imdbId: 'tt0017136',
  posterUrl: '/p.jpg',
  picks: [],
  totalPoints: 0,
  totalPicks: 0,
} as unknown as MamMovieWithPicks;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setMovieSeen.mockResolvedValue({ ok: true });
});

describe('MamMovieCard seen button', () => {
  it('is hidden when seen state is not provided', () => {
    render(<MamMovieCard movie={movie} />);
    expect(screen.queryByRole('button', { name: /vista/i })).toBeNull();
  });

  it('toggles without following the card link, and saves', async () => {
    const onClick = vi.fn();
    const { container } = render(
      <div role="presentation" onClick={onClick}>
        <MamMovieCard movie={movie} seen={false} />
      </div>
    );
    const button = screen.getByRole('button', { name: 'Marcar como vista' });
    expect(button.closest('a')).toBeNull();
    expect(container.querySelectorAll('a').length).toBeGreaterThan(0);

    fireEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(mocks.setMovieSeen).toHaveBeenCalledWith({ movieId: 7, seen: true })
    );
    expect(
      screen.getByRole('button', { name: 'Quitar de vistas' })
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('reverts and shows the error when saving fails', async () => {
    mocks.setMovieSeen.mockResolvedValue({ ok: false, error: 'No encontramos esa película.' });
    render(<MamMovieCard movie={movie} seen={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como vista' }));
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith('No encontramos esa película.')
    );
    expect(
      screen.getByRole('button', { name: 'Marcar como vista' })
    ).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('MamMovieCard poster', () => {
  it('asks for w500 once when the stored URL is already a full TMDB URL', () => {
    render(
      <MamMovieCard
        movie={{ ...movie, posterUrl: 'https://image.tmdb.org/t/p/original/p.jpg' }}
      />
    );
    expect(screen.getByRole('img', { name: 'Metropolis' })).toHaveAttribute(
      'src',
      'https://image.tmdb.org/t/p/w500/p.jpg'
    );
  });

  it('loads eagerly only when asked', () => {
    const { rerender } = render(<MamMovieCard movie={movie} />);
    const poster = () => screen.getByRole('img', { name: 'Metropolis' });
    expect(poster()).not.toHaveAttribute('loading');

    rerender(<MamMovieCard movie={movie} eager />);
    expect(poster()).toHaveAttribute('loading', 'eager');
  });
});

describe('MamMovieCard poster box', () => {
  it('is marked in flight only for the card whose poster is in the sheet', async () => {
    let sheet!: ReturnType<typeof useMovieSheet>;
    function Controls() {
      const value = useMovieSheet();
      useEffect(() => {
        sheet = value;
      });
      return null;
    }
    const { container } = render(
      <NuqsTestingAdapter hasMemory>
        <MovieSheetProvider>
          <Controls />
          <MamMovieCard movie={movie} />
          <MamMovieCard movie={movie} />
        </MovieSheetProvider>
      </NuqsTestingAdapter>
    );
    const inFlight = () =>
      Array.from(container.querySelectorAll('.poster-box'), (box) =>
        box.hasAttribute('data-poster-flight')
      );
    expect(inFlight()).toEqual([false, false]);

    act(() => {
      sheet.setSource({
        cardId: container.querySelector<HTMLElement>('[data-poster-card]')!
          .dataset.posterCard!,
        movieId: 7,
        title: 'Metropolis',
        posterUrl: '/p.jpg',
        pathname: '/mam',
        sizes: '200px',
        trigger: document.body,
      });
    });
    expect(inFlight()).toEqual([true, false]);

    act(() => void sheet.setMovieId(7));
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(1));
    expect(inFlight()).toEqual([true, false]);
  });

  it('has no image when the movie has no poster', () => {
    const { container } = render(<MamMovieCard movie={{ ...movie, posterUrl: '' }} />);
    expect(container.querySelector('.poster-box')).not.toBeNull();
    expect(container.querySelector('.poster-box img')).toBeNull();
  });
});

describe('MamMovieCard participants button', () => {
  it('is named by the count and the visible initials', () => {
    const pick = (id: number, displayName: string) => ({
      id,
      participant: { id, displayName, slug: String(id), user: null },
    });
    render(
      <MamMovieCard
        movie={
          {
            ...movie,
            picks: [pick(1, 'Ana Perez'), pick(2, 'Bruno Diaz')],
          } as unknown as MamMovieWithPicks
        }
      />
    );
    const button = screen.getByRole('button', { name: /^Ver participantes \(2\):/ });
    expect(button).toHaveAccessibleName(/AP\s*BD/);
  });
});
