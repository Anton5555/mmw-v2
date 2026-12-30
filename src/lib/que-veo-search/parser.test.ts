import { describe, expect, it } from 'vitest';
import { parseQuery, parserFound, type Found } from './parser';
import { PHRASE_DIRECTORS, PHRASES, PHRASES_YEAR, type Phrase } from './phrases.fixture';

const options = { directors: PHRASE_DIRECTORS, year: PHRASES_YEAR };

const sorted = <T>(values: T[] = []) => values.toSorted();

const shape = (found: Found) => ({
  g: sorted(found.genres),
  c: sorted(found.countries),
  d: sorted(found.decades),
  from: found.yearFrom,
  to: found.yearTo,
  max: found.maxMinutes,
  min: found.minMinutes,
  dir: found.director,
  th: sorted(found.themes),
});

const expected = (p: Phrase) => ({
  g: sorted(p.g),
  c: sorted(p.c),
  d: sorted(p.d),
  from: p.from ?? null,
  to: p.to ?? null,
  max: p.max ?? null,
  min: p.min ?? null,
  dir: p.dir ?? null,
  th: sorted(p.th),
});

describe('parser on the invented phrases', () => {
  it.each(Object.entries(PHRASES))('%s', (_, phrases: Phrase[]) => {
    const got = phrases.map((p) => {
      const parsed = parseQuery(p.t, options);
      return { t: p.t, model: parsed.delicate, ...shape(parserFound(parsed)) };
    });

    expect(got).toEqual(
      phrases.map((p) => ({ t: p.t, model: p.model ?? false, ...expected(p) }))
    );
  });
});

describe('unread words', () => {
  const parse = (text: string) => parseQuery(text, options);

  it.each([
    'una de terror de los 80',
    'comedia romántica argentina',
    'algo de Hitchcock',
    'una de viajes en el tiempo',
    'una de Spielberg cortita',
    'una bélica, que no sea de Estados Unidos',
  ])('reads all of "%s"', (text) => {
    expect(parse(text).unread).toBe(false);
  });

  it.each([
    'una de terror con nenes malditos',
    'peli de atracos ambientada en Londres',
    'comdia francesa',
    'una de Kubrik',
    'una indie',
  ])('leaves something of "%s" to the model', (text) => {
    expect(parse(text).unread).toBe(true);
  });

  it('keeps a typo apart from what it read', () => {
    const { read, guesses } = parse('terorr mexicano');

    expect(read.genres).toEqual([]);
    expect(read.countries).toEqual(['MX']);
    expect(guesses.genres).toEqual(['Horror']);
  });

  it('does not guess from a short word', () => {
    expect(parserFound(parse('una indie')).countries).toEqual([]);
  });

  it('a parent is not an old movie, and "poca historia" is not History', () => {
    expect(parse('para ver con mi viejo').read.yearTo).toBeNull();
    expect(parserFound(parse('poca historia')).genres).toEqual([]);
  });
});

describe('delicate phrases', () => {
  const parse = (text: string) => parseQuery(text, options);

  it.each([
    'películas que no sean de terror',
    'no quiero una de terror',
    'no quiero ver nada de terror',
    'que no sea muy de terror',
    'sin nada de terror',
    'nada de terror ni suspenso',
    'cualquier cosa menos terror',
    'todo excepto el terror',
    'salvo las de terror',
    'que no me haga tener miedo',
    'terror no',
    'cero terror',
    'no me gustaría una de terror',
    'no aguantaría una de terror',
    'fuera el terror',
    'prohibido el terror',
    'me niego a ver terror',
    'lejos del terror',
    'terror, paso',
    'que no sean terrores',
  ])('"%s" adds no genre', (text) => {
    const { read, guesses } = parse(text);

    expect([...read.genres, ...guesses.genres]).toEqual([]);
  });

  it.each([
    'que no sea de terror',
    'sin terror',
    'nada de terror ni suspenso',
    'no quiero terror',
  ])('"%s" needs no model only as a simple form', (text) => {
    expect(parse(text).delicate).toBe(text === 'no quiero terror');
  });

  it('records what a simple form excludes', () => {
    expect(parse('que no sea de terror ni japonesa').excluded).toMatchObject({
      genres: ['Horror'],
      countries: ['JP'],
    });
    expect(parse('que no sea de Woody Allen').excluded.directors).toEqual(['Woody Allen']);
    expect(parse('nada de Allen').excluded.directors).toEqual(['Woody Allen']);
    expect(parse('que no sea en blanco y negro').excluded.themes).toEqual(['blackAndWhite']);
    expect(parse('sin biográficos').excluded.themes).toEqual(['biography']);
    expect(parse('que no sea vieja').excluded.years).toBe(true);
    expect(parse('no muy larga').excluded.length).toBe(true);
  });

  it('keeps the clauses with no negation', () => {
    const { read, delicate } = parse('una argentina de los 80 aunque no me copa el romance');

    expect(delicate).toBe(true);
    expect(shape(read)).toEqual(expected({ t: '', c: ['AR'], d: [1980] }));
  });

  it('knows plurals', () => {
    expect(parse('unas italianas románticas').read).toMatchObject({
      genres: ['Romance'],
      countries: ['IT'],
    });
  });
});
