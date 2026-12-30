import { describe, expect, it, vi } from 'vitest';
import { GENRE_LABELS, NO_QUE_VEO_FILTERS, type QueVeoFilters } from '@/lib/que-veo-filters';
import { searchQueVeo } from './index';
import type { ModelAnswer } from './model';
import { parseQuery, parserFound } from './parser';
import { PHRASE_DIRECTORS } from './phrases.fixture';

const known = {
  directors: PHRASE_DIRECTORS,
  countries: ['AR', 'FR', 'JP', 'KR', 'US'],
  keywords: ['supernatural'],
  year: 2026,
};

const answer = (some: Partial<ModelAnswer> = {}): ModelAnswer => ({
  genres: [],
  countries: [],
  decades: [],
  yearFrom: null,
  yearTo: null,
  maxMinutes: null,
  minMinutes: null,
  director: null,
  keywords: [],
  ...some,
});

const only = (some: Partial<QueVeoFilters>) => ({ ...NO_QUE_VEO_FILTERS, ...some });

const search = (text: string, reply?: ModelAnswer) =>
  searchQueVeo(text, { ...known, model: reply ? async () => reply : null });

type Row = [
  text: string,
  without: Partial<QueVeoFilters>,
  reply: Partial<ModelAnswer>,
  withModel: Partial<QueVeoFilters>,
];

const max = (maxMinutes: number) => ({ maxMinutes });
const comedy = { genres: ['Comedy'] };
const action = { genres: ['Action'] };
const horror = { genres: ['Horror'] };

/** Phrases a review found the old rules inverting. Without a model, nothing unwanted. */
const ROWS: Row[] = [
  ['no quiero que sea de terror', {}, {}, {}],
  ['una comedia, no quiero que sea yanqui', {}, comedy, comedy],
  ['no quiero que sea vieja', {}, { yearFrom: 1980 }, { yearFrom: 1980 }],
  ['no quiero que sea larga', {}, max(120), max(120)],
  ['no quiero que sea de los 80', {}, { decades: [1990, 2000] }, { decades: ['1990', '2000'] }],
  ['no me gustaría que sea de terror', {}, {}, {}],
  ['no hace falta que sea de terror', {}, {}, {}],
  ['no quiero una peli de más de dos horas', {}, max(120), max(120)],
  ['una comedia, nada que dure más de dos horas', {}, { ...comedy, ...max(120) }, { ...comedy, ...max(120) }],
  ['una de acción que no se pase de dos horas', {}, { ...action, ...max(120) }, { ...action, ...max(120) }],
  ['no me gustan las de más de dos horas', {}, max(120), max(120)],
  ['no tengo más de dos horas', {}, max(120), max(120)],
  ['evitar las de más de dos horas', {}, max(120), max(120)],
  ['una francesa de antes de los 80', { countries: ['FR'], yearTo: 1979 }, {}, { countries: ['FR'], yearTo: 1979 }],
  ['terror de antes de los 90', { ...horror, yearTo: 1989 }, {}, { ...horror, yearTo: 1989 }],
  ['películas anteriores a los 80', { yearTo: 1979 }, {}, { yearTo: 1979 }],
  ['una comedia hasta el 2000', { ...comedy, yearTo: 2000 }, {}, { ...comedy, yearTo: 2000 }],
  ['el terror no me gusta, algo de acción', {}, action, action],
  ['las de terror no me gustan', {}, {}, {}],
  ['terror no quiero', {}, {}, {}],
  ['odio las comedias románticas, una de acción', {}, action, action],
  ['detesto el terror', {}, {}, {}],
  ['me aburren los documentales', {}, {}, {}],
  ['una de terror con poca sangre', {}, horror, horror],
  ['no estoy de humor para dramas, una comedia', {}, comedy, comedy],
  ['nunca vi una coreana', {}, { countries: ['KR'] }, { countries: ['KR'] }],
  ['no conozco nada de Kurosawa', {}, { director: 'Akira Kurosawa' }, { director: 'Akira Kurosawa' }],
  ['una de terror que no dé mucho miedo', {}, horror, horror],
  ['no me decido entre terror y suspenso', {}, { genres: ['Thriller'] }, { genres: ['Thriller'] }],
  ['quiero nada más que terror', {}, horror, horror],
  ['no más corta que dos horas', {}, { minMinutes: 120 }, { minMinutes: 120 }],
  ['no tan larga como de tres horas', {}, max(180), max(180)],
  ['no me jode que sea vieja', {}, {}, {}],
];

describe('delicate phrases', () => {
  it.each(ROWS)('"%s" without a model has no unwanted filter', async (text, without) => {
    expect(await search(text)).toEqual(only(without));
  });

  it.each(ROWS)('"%s" with a model', async (text, _, reply, withModel) => {
    expect(await search(text, answer(reply))).toEqual(only(withModel));
  });

  // A negation after punctuation that names nothing points back at what came before.
  it.each(['terror, no gracias', 'terror, ni loco', 'terror pero no', 'no quiero: terror'])(
    '"%s" adds no genre',
    async (text) => {
      expect(await search(text)).toEqual(NO_QUE_VEO_FILTERS);
    }
  );

  it.each(Object.values(GENRE_LABELS))('never gives %s when it is rejected', (label) => {
    for (const text of [
      `no quiero ${label}`,
      `no quiero que sea de ${label}`,
      `${label} no me gusta`,
      `odio ${label}`,
    ]) {
      const { genres } = parserFound(parseQuery(text, known));

      expect({ text, genres }).toEqual({ text, genres: [] });
    }
  });

  // Lists, refusals and dislikes a review found inverted, for every genre.
  it.each(Object.values(GENRE_LABELS))('never gives %s from a longer rejection', (label) => {
    for (const text of [
      `que no sea western, ${label} o guerra`,
      `nada de western, ${label}, guerra`,
      `no quiero western, ${label}`,
      `odio el western, ${label} y guerra`,
      `${label}, mejor no`,
      `${label}, no tengo ganas`,
      `${label}, no me copa`,
      `${label}, ni a palos`,
      `${label}, western, no gracias`,
      `me cansaron las de ${label}`,
      `me hartó ${label}`,
      `una comedia sin ${label}, western`,
    ]) {
      const { genres } = parserFound(parseQuery(text, known));

      expect({ text, genres }).toEqual({ text, genres: [] });
    }
  });

  it('keeps nothing when the model agrees there is no wish', async () => {
    expect(await search('terror, mejor no', answer())).toEqual(NO_QUE_VEO_FILTERS);
    expect(await search('no quiero terror, drama o guerra', answer())).toEqual(NO_QUE_VEO_FILTERS);
  });

  it('a word that is also an object property is just a word', () => {
    expect(() => parseQuery('sin constructor, sin terror', known)).not.toThrow();
  });

  it('asks the model about a delicate phrase even when the parser read the rest', async () => {
    const model = vi.fn(async () => answer());

    await searchQueVeo('una comedia, no quiero que sea yanqui', { ...known, model });

    expect(model).toHaveBeenCalledOnce();
  });

  it('the model replaces what the parser read, not what was excluded', async () => {
    expect(
      await search(
        'una francesa, sin terror, nada muy raro',
        answer({ genres: ['Horror', 'Drama'], countries: ['AR'] })
      )
    ).toEqual(only({ genres: ['Drama'], countries: ['AR'] }));
  });

  it('a limit of a simple form beats the model', async () => {
    expect(
      await search('no más de 90 minutos, odio el terror', answer({ minMinutes: 150 }))
    ).toEqual(only(max(90)));
  });
});

describe('years and lengths', () => {
  it.each<[string, Partial<QueVeoFilters>]>([
    ['antes de los 80', { yearTo: 1979 }],
    ['antes de los ochenta', { yearTo: 1979 }],
    ['anteriores a los 80', { yearTo: 1979 }],
    ['después de los 90', { yearFrom: 2000 }],
    ['posteriores a los noventa', { yearFrom: 2000 }],
    ['desde los 80', { yearFrom: 1980 }],
    ['a partir de los ochenta', { yearFrom: 1980 }],
    ['hasta el 2000', { yearTo: 2000 }],
    ['hasta los 80', { yearTo: 1989 }],
    ['antes de 1990', { yearTo: 1989 }],
    ['antes del dos mil', { yearTo: 1999 }],
    ['posterior a 2010', { yearFrom: 2010 }],
    ['de menos de 2hs', max(120)],
    ['2 h', max(120)],
    ['arriba de dos horas', { minMinutes: 120 }],
    ['de más de tres horas, menos de 2 horas', {}],
    ['entre 2005 y 1995', {}],
  ])('"%s"', async (text, expected) => {
    expect(await search(text)).toEqual(only(expected));
  });

  it.each<[string, string, Partial<ModelAnswer>, Partial<QueVeoFilters>]>([
    ['years beat decades', 'submarinos', { decades: [1900, 1910, 1920, 1930, 1940, 1950, 1960, 1970], yearTo: 1979 }, { yearTo: 1979 }],
    ['more than 3 decades are a range', 'submarinos', { decades: [1990, 1950, 1960, 1970] }, { yearFrom: 1950, yearTo: 1999 }],
    ['min above max', 'submarinos', { minMinutes: 150, maxMinutes: 100 }, {}],
    ['from above to', 'submarinos', { yearFrom: 2000, yearTo: 1990 }, {}],
    ['a range inside an excluded decade', 'submarinos, sin los 80', { yearFrom: 1980, yearTo: 1989 }, {}],
    ['many decades around an excluded one', 'submarinos, sin los 80', { decades: [1960, 1970, 1980, 1990, 2000] }, { decades: ['1960', '1970', '1990', '2000'] }],
    ['excluded years', 'submarinos, que no sea de antes del 2000', { yearTo: 1999 }, {}],
    ['excluded age', 'submarinos, que no sea vieja', { yearTo: 1979, decades: [1950] }, {}],
    ['excluded length', 'submarinos, que no sea larga', { minMinutes: 150 }, {}],
  ])('%s', async (_, text, reply, expected) => {
    expect(await search(text, answer(reply))).toEqual(only(expected));
  });
});

describe('limits said in other ways', () => {
  it.each([
    ['tres horas como máximo', null, 180],
    ['que dure tres horas máximo', null, 180],
    ['dos horas y media como mucho', null, 150],
    ['que dure como mucho tres horas', null, 180],
    ['a lo sumo tres horas', null, 180],
    ['dos horas mínimo', 120, null],
    ['de dos horas o más', 120, null],
    ['de dos horas para arriba', 120, null],
    ['90 minutos como mínimo', 90, null],
    ['que no dure más de 2,5 horas', null, 150],
    ['menos de 2.5 horas', null, 150],
    ['que dure menos de 1.5 horas', null, 90],
    ['una comedia, no más de dos horas', null, 120],
  ])('"%s"', (text, minMinutes, maxMinutes) => {
    const { read, delicate } = parseQuery(text, known);

    expect(read).toMatchObject({ minMinutes, maxMinutes });
    expect(delicate).toBe(false);
  });
});
