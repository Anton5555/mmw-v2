import { describe, expect, it } from 'vitest';
import { NO_MOVIE_FILTERS } from '@/lib/movie-filters';
import { searchElsewhereLinks } from './search-elsewhere';

const filters = {
  ...NO_MOVIE_FILTERS,
  genres: ['Horror'],
  countries: ['JP'],
  decades: ['1980'],
  directors: ['Nobuhiko Obayashi'],
};

const read = (href: string) => {
  const url = new URL(href, 'http://test');
  return [url.pathname, Object.fromEntries(url.searchParams)];
};

const links = (input: Partial<Parameters<typeof searchElsewhereLinks>[0]>) =>
  searchElsewhereLinks({ filters: NO_MOVIE_FILTERS, hideSeen: false, ...input }).map(
    ({ label, href }) => [label, ...read(href)]
  );

describe('searchElsewhereLinks', () => {
  it('carries the filters to MAM and to ¿Qué veo? with all services', () => {
    expect(links({ filters, hideSeen: true })).toEqual([
      [
        'Buscar en MAM',
        '/mam',
        {
          genre: 'Horror',
          country: 'JP',
          decada: '1980',
          director: 'Nobuhiko Obayashi',
          ocultarVistas: 'true',
        },
      ],
      [
        'Buscar en ¿Qué veo?',
        '/que-veo',
        {
          disponible: 'pais',
          genero: 'Horror',
          pais: 'JP',
          decada: '1980',
          director: 'Nobuhiko Obayashi',
        },
      ],
    ]);
  });

  it('sends a title to MAM only', () => {
    expect(links({ title: 'heat', filters })).toEqual([
      ['Buscar en MAM', '/mam', expect.objectContaining({ title: 'heat', genre: 'Horror' })],
    ]);
  });

  it('sends every director to MAM and the first to ¿Qué veo?', () => {
    const [mam, queVeo] = links({
      filters: { ...NO_MOVIE_FILTERS, directors: ['Wes Craven', 'John Carpenter'] },
    });

    expect(JSON.stringify(mam)).toMatch(/Wes Craven.*John Carpenter/);
    expect(queVeo[2]).toEqual({ disponible: 'pais', director: 'Wes Craven' });
  });

  it('offers both with only the seen movies hidden', () => {
    expect(links({ hideSeen: true })).toEqual([
      ['Buscar en MAM', '/mam', { ocultarVistas: 'true' }],
      ['Buscar en ¿Qué veo?', '/que-veo', { disponible: 'pais' }],
    ]);
  });
});
