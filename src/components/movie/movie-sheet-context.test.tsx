// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import {
  MovieSheetProvider,
  useMovieSheet,
  usePosterRole,
} from './movie-sheet-context';

let sheet: ReturnType<typeof useMovieSheet>;

function Controls() {
  const value = useMovieSheet();
  useEffect(() => {
    sheet = value;
  });
  return null;
}

function Card({ cardId, movieId = 7 }: { cardId: string; movieId?: number }) {
  return <p data-testid={cardId}>{usePosterRole(cardId, movieId)}</p>;
}

const role = (cardId: string) => screen.getByTestId(cardId).textContent;

describe('usePosterRole', () => {
  it('is idle without a provider', () => {
    render(<Card cardId="a" />);
    expect(role('a')).toBe('idle');
  });

  it('follows only the tapped card, even when the movie is shown twice', async () => {
    render(
      <NuqsTestingAdapter hasMemory>
        <MovieSheetProvider>
          <Controls />
          <Card cardId="a" />
          <Card cardId="b" />
        </MovieSheetProvider>
      </NuqsTestingAdapter>
    );

    act(() => {
      sheet.setSource({
        cardId: 'a',
        movieId: 7,
        title: 'Metropolis',
        posterUrl: '/p.jpg',
        sizes: '200px',
        pathname: '/mam',
        trigger: document.body,
      });
    });
    expect(role('a')).toBe('source');
    expect(role('b')).toBe('idle');

    act(() => void sheet.setMovieId(7));
    await waitFor(() => expect(role('a')).toBe('away'));
    expect(role('b')).toBe('idle');

    act(() => void sheet.setMovieId(null));
    await waitFor(() => expect(role('a')).toBe('source'));
    expect(role('b')).toBe('idle');
  });
});
