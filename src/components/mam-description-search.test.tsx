// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { NO_MOVIE_FILTERS } from '@/lib/movie-filters';

const action = vi.hoisted(() => vi.fn());
vi.mock('@/lib/actions/mam/search', () => ({ searchMamAction: action }));

import { MamDescriptionButton } from './mam/description-search';
import { MamMovieFilters } from './mam-movie-filters';
import { SeenFilterSwitch } from './movie/seen-filter-switch';

const PLACEHOLDER = 'Título, o qué tenés ganas de ver';

const understood = {
  ok: true,
  params: {
    title: '',
    imdb: '',
    participants: [],
    genre: ['Horror'],
    country: ['JP'],
    director: [],
    decada: [],
    duracion: null,
    tema: [],
    desde: null,
    hasta: null,
    minutosMin: null,
    minutosMax: null,
    page: null,
    ocultarVistas: true,
  },
};

function renderIn(searchParams: string, children: React.ReactNode) {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate} hasMemory>
      {children}
    </NuqsTestingAdapter>
  );
  return () =>
    Object.fromEntries(onUrlUpdate.mock.lastCall?.[0].searchParams as URLSearchParams);
}

const filters = (
  <MamMovieFilters
    participants={[]}
    genres={[]}
    directors={[]}
    countries={[]}
    accepted={NO_MOVIE_FILTERS}
    themes={[]}
    descriptionSearch
  />
);

beforeEach(() => action.mockReset());

describe('MAM description search', () => {
  it('typing only filters by title; Enter reads it and replaces the filters', async () => {
    action.mockResolvedValue(understood);
    const url = renderIn('?genre=Comedy&decada=1980&disponible=pais&imdb=tt1&page=3', filters);
    const box = screen.getByPlaceholderText(PLACEHOLDER);

    await userEvent.type(box, 'terror japonés');
    expect(action).not.toHaveBeenCalled();

    await userEvent.type(box, '{Enter}');

    expect(action).toHaveBeenCalledExactlyOnceWith('terror japonés');
    await waitFor(() =>
      expect(url()).toEqual({
        disponible: 'pais',
        genre: 'Horror',
        country: 'JP',
        ocultarVistas: 'true',
      })
    );
    expect(box).toHaveProperty('value', '');
  });

  it.each([
    [
      'a filter is picked',
      () => screen.getByRole('switch'),
      { title: 'terror', ocultarVistas: 'true' },
    ],
    ['the search is cleared', () => document.querySelector('.lucide-x')!.closest('button')!, {}],
  ])('ignores a late answer when %s meanwhile', async (_case, control, left) => {
    let answer: (value: unknown) => void = () => {};
    action.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const url = renderIn(
      '',
      <>
        {filters}
        <SeenFilterSwitch />
      </>
    );
    const box = screen.getByPlaceholderText(PLACEHOLDER);

    await userEvent.type(box, 'terror{Enter}');
    await userEvent.click(control());
    await act(async () => answer(understood));

    await waitFor(() => expect(url()).toEqual(left));
  });

  it('keeps the title search when a movie matches', async () => {
    action.mockResolvedValue({ ok: true, params: null });
    const url = renderIn('', filters);
    const box = screen.getByPlaceholderText(PLACEHOLDER);

    await userEvent.type(box, 'drive{Enter}');

    await waitFor(() => expect(url()).toEqual({ title: 'drive' }));
    expect(box).toHaveProperty('value', 'drive');
  });

  it('the button of the empty result reads the title as a description', async () => {
    action.mockResolvedValue(understood);
    const url = renderIn('?title=terror', <MamDescriptionButton text="terror" showPrivacyNote />);

    expect(screen.getByText(/Cloudflare/)).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: 'Buscar «terror» como descripción' })
    );

    expect(action).toHaveBeenCalledExactlyOnceWith('terror');
    await waitFor(() => expect(url()).toMatchObject({ genre: 'Horror' }));
    expect(url()).not.toHaveProperty('title');
  });
});
