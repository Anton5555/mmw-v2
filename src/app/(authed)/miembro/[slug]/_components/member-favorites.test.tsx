import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MemberFavorites as Favorites } from '@/lib/api/member-favorites';
import { MemberFavorites } from './member-favorites';

const movie = (movieId: number, title: string, inMam = false) => ({
  movieId,
  title,
  posterUrl: '',
  inMam,
});

const FILLED: Favorites = {
  podium: [
    { ...movie(1, 'Primera', true), note: 'La vi veinte veces' },
    { ...movie(2, 'Segunda'), note: null },
    { ...movie(3, 'Tercera'), note: null },
  ],
  runnersUp: [movie(4, 'Casi')],
};
const EMPTY: Favorites = { podium: [], runnersUp: [] };

const render = (favorites: Favorites, isOwn: boolean) =>
  renderToStaticMarkup(<MemberFavorites favorites={favorites} isOwn={isOwn} />);

describe('MemberFavorites', () => {
  it('lists the podium in order, then "Casi entran", with notes', () => {
    const html = render(FILLED, false);
    const at = ['Primera', 'Segunda', 'Tercera', 'Casi entran', 'href="/year-tops/movie/4"'].map(
      (text) => html.indexOf(text)
    );
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBeGreaterThan(-1);
    expect(html).toContain('La vi veinte veces');
    // MAM picks lead to the MAM page, the rest to the Top del Año one.
    expect(html).toContain('href="/mam/movie/1"');
    expect(html).toContain('href="/year-tops/movie/2"');
    expect(html).not.toContain('Editar');
  });

  it('gives the owner an edit link', () => {
    expect(render(FILLED, true)).toContain('Editar');
  });

  it('invites only the owner when empty', () => {
    expect(render(EMPTY, true)).toContain('href="/mi-podio"');
    expect(render(EMPTY, false)).toBe('');
  });
});
