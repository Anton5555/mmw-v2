import { describe, expect, it } from 'vitest';
import { buildCommands, filterLists, matchesQuery } from './palette-commands';

const hrefs = (o: { hasMamParticipant: boolean; ltaRatingOpen: boolean }) =>
  buildCommands(o).map((c) => c.href);

describe('buildCommands', () => {
  it('lote command appears only while ratings are open', () => {
    expect(hrefs({ hasMamParticipant: false, ltaRatingOpen: true })).toContain(
      '/imdb-lta/lote'
    );
    expect(hrefs({ hasMamParticipant: false, ltaRatingOpen: false })).not.toContain(
      '/imdb-lta/lote'
    );
  });

  it('Mis picks del MAM appears only for users with a MAM participant', () => {
    expect(hrefs({ hasMamParticipant: true, ltaRatingOpen: false })).toContain(
      '/mam/my-list'
    );
    expect(hrefs({ hasMamParticipant: false, ltaRatingOpen: false })).not.toContain(
      '/mam/my-list'
    );
  });

  it('always includes the sections and personal shortcuts', () => {
    const all = hrefs({ hasMamParticipant: false, ltaRatingOpen: false });
    for (const h of [
      '/lists',
      '/calendar',
      '/mam',
      '/imdb-lta',
      '/year-tops',
      '/oscars',
      '/about',
      '/imdb-lta/rate',
      '/year-tops/mi-top',
      '/oscars/predictions',
    ]) {
      expect(all).toContain(h);
    }
  });
});

describe('matchesQuery', () => {
  it('ignores accents and case', () => {
    expect(matchesQuery('Calendario', 'calendario')).toBe(true);
    expect(matchesQuery('Oscalos', 'OSCALOS')).toBe(true);
    expect(matchesQuery('Top del Año', 'ano')).toBe(true);
    expect(matchesQuery('Ciénaga', 'cienaga')).toBe(true);
    expect(matchesQuery('MAM', 'xyz')).toBe(false);
  });

  it('matches through keywords', () => {
    const lote = buildCommands({
      hasMamParticipant: false,
      ltaRatingOpen: true,
    }).find((c) => c.href === '/imdb-lta/lote')!;
    expect(matchesQuery(`${lote.label} ${lote.keywords.join(' ')}`, 'lote')).toBe(
      true
    );
  });
});

describe('filterLists', () => {
  const lists = [
    { id: 1, name: 'Terror clásico', status: 'PUBLISHED' as const },
    { id: 2, name: 'Comedia', status: 'OPEN' as const },
  ];
  it('filters by name ignoring accents', () => {
    expect(filterLists(lists, 'clasico').map((l) => l.id)).toEqual([1]);
  });
  it('returns nothing for an empty query', () => {
    expect(filterLists(lists, '  ')).toEqual([]);
  });
});
