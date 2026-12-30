// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { NO_MOVIE_FILTERS } from '@/lib/movie-filters';

const action = vi.hoisted(() => vi.fn());
vi.mock('@/lib/actions/lists/search', () => ({ searchListAction: action }));

import { ListMovieFilters } from './list-movie-filters';

describe('list description search', () => {
  it('Enter reads the text for this list, and "que no vi" reaches the URL', async () => {
    action.mockResolvedValue({
      ok: true,
      params: { title: '', genre: ['Horror'], ocultarVistas: true },
    });
    const onUrlUpdate = vi.fn();
    render(
      <NuqsTestingAdapter onUrlUpdate={onUrlUpdate} hasMemory>
        <ListMovieFilters
          listId={4}
          genres={[]}
          directors={[]}
          countries={[]}
          accepted={NO_MOVIE_FILTERS}
          themes={[]}
        />
      </NuqsTestingAdapter>
    );
    const box = screen.getByPlaceholderText('Título, o qué tenés ganas de ver');

    await userEvent.type(box, 'terror que no vi{Enter}');

    expect(action).toHaveBeenCalledExactlyOnceWith(4, 'terror que no vi');
    await waitFor(() =>
      expect(
        Object.fromEntries(onUrlUpdate.mock.lastCall?.[0].searchParams as URLSearchParams)
      ).toEqual({ genre: 'Horror', ocultarVistas: 'true' })
    );
  });
});
