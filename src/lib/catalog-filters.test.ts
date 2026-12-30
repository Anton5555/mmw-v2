import { describe, expect, it } from 'vitest';
import { cleanCatalogFilters } from './catalog-filters';
import { NO_MOVIE_FILTERS } from './movie-filters';
import { cleanQueVeoFilters } from './que-veo-filters';
import { loadMamMoviesSearchParams, loadQueVeoSearchParams } from './searchParams';

const known = { countries: ['AR', 'US'], directors: ['Jane Doe', 'John Roe'], keywords: ['heist'] };

const fromMamUrl = (query: string) =>
  cleanCatalogFilters(loadMamMoviesSearchParams(query), known);

describe('MAM and list URLs', () => {
  it('old links give the same filters', () => {
    expect(
      fromMamUrl('?genre=Romance,Comedy&director=John%20Roe,Jane%20Doe&country=us,AR')
    ).toEqual({
      ...NO_MOVIE_FILTERS,
      genres: ['Comedy', 'Romance'],
      directors: ['Jane Doe', 'John Roe'],
      countries: ['AR', 'US'],
    });
  });

  it('drops unknown values', () => {
    expect(
      fromMamUrl(
        '?genre=Nope&director=Nobody&country=ZZ&decada=1995&duracion=eterna&tema=nope&desde=3&minutosMax=0'
      )
    ).toEqual(NO_MOVIE_FILTERS);
  });

  it('gives the same filters as the ¿Qué veo? URL', () => {
    const shared =
      'director=Jane%20Doe&decada=1990&duracion=hasta90&tema=heist&desde=1995&hasta=1999&minutosMin=60&minutosMax=100';
    const mam = fromMamUrl(`?genre=Comedy&country=AR&${shared}`);

    expect(mam).toEqual(
      cleanQueVeoFilters(loadQueVeoSearchParams(`?genero=Comedy&pais=AR&${shared}`), known)
    );
    expect(mam).toMatchObject({ length: 'hasta90', themes: ['heist'], minMinutes: 60 });
  });
});
