import { describe, expect, it } from 'vitest';
import { readMamWords } from './mam-words';
import { scrubParticipantNames, type SearchParticipant } from './participant-names';
import { parseQuery } from './parser';

/** Invented members. */
const participants: SearchParticipant[] = [
  { slug: 'ana-gomez', names: ['Ana', 'ana-gomez', 'Ana Gómez'] },
  { slug: 'luna', names: ['Luna', 'luna'] },
  { slug: 'lucas', names: ['Lucas', 'lucas'] },
  { slug: 'tito', names: ['Tito', 'tito', 'Ernesto Paz'] },
];
const allNames = participants.flatMap(({ names }) => names);
const directors = ['George Lucas', 'Bigas Luna', 'Alfred Hitchcock'];

const read = (text: string) => readMamWords(text, participants);

/** What `server.ts` sends: the text left over, without any member's name. */
const sent = (text: string) => scrubParticipantNames(read(text).text, allNames, directors);

const nothing = { hideSeen: false, myServices: false, participants: [] as string[] };

/** Every word of every name, as a member could type it. */
const NAME_WORDS = /\b(ana|gomez|luna|lucas|tito|ernesto|paz|anagomez|ernestopaz)\b/;
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

describe('readMamWords', () => {
  it.each(['que no vi', 'que no haya visto', 'sin ver', 'que todavía no vi', 'QUE NO VÍ'])(
    '"%s" hides the seen movies',
    (words) => {
      expect(read(`terror ${words}`)).toMatchObject({
        ...nothing,
        hideSeen: true,
        text: 'terror',
      });
    }
  );

  it.each(['en mis servicios', 'que tenga en mis servicios', 'En Mis Servicios'])(
    '"%s" asks for the member’s services',
    (words) => {
      expect(read(`terror ${words}`)).toMatchObject({
        ...nothing,
        myServices: true,
        text: 'terror',
      });
    }
  );

  it('"que no vi" does not make the phrase a negation', () => {
    const { text } = read('una de terror japonesa que no vi');
    const parsed = parseQuery(text, { directors });

    expect(parsed.delicate).toBe(false);
    expect(parsed.read).toMatchObject({ genres: ['Horror'], countries: ['JP'] });
  });

  it.each([
    'las que votó Ana',
    'las que eligió ana',
    'de la lista de ANA GOMEZ',
    'las que voto Ana Gómez',
    'que votaron ana-gomez',
  ])('"%s" filters by that participant', (words) => {
    expect(read(words)).toEqual({
      ...nothing,
      participants: ['ana-gomez'],
      text: '',
    });
  });

  it('matches the linked user’s name, and reads several', () => {
    const text = 'terror, las que votó Ernesto Paz y Ana';
    expect(read(text).participants).toEqual(['tito', 'ana-gomez']);
    expect(sent(text)).not.toMatch(NAME_WORDS);
  });

  it('ignores an unknown name', () => {
    expect(read('terror, las que votó Fulano')).toMatchObject(nothing);
    expect(sent('terror, las que votó Fulano')).not.toMatch(/fulano/i);
    expect(read('las que votó Fulano').text).toBe('');
  });

  it('keeps a director’s full name, even with a participant’s word in it', () => {
    expect(sent('algo de George Lucas')).toBe('algo de George Lucas');
    expect(sent('una de Bigas Luna rara')).toBe('una de Bigas Luna rara');
    expect(sent('George Lucas, como le gusta a Lucas')).not.toMatch(/a Lucas/);
  });

  it('removes a participant called like a word or a director', () => {
    expect(read('una con luna llena')).toMatchObject({ ...nothing, text: 'una con luna llena' });
    expect(sent('una con luna llena')).not.toMatch(/luna/i);
    expect(sent('algo de Lucas')).not.toMatch(/lucas/i);
  });

  it.each([
    'que no vi',
    'que no haya visto',
    'sin ver',
    'en mis servicios',
    'que tenga en mis servicios',
    'las que votó',
    'las que eligió',
    'de la lista de',
    '',
  ])('after "%s" the model gets no participant name', (form) => {
    const names = [
      'Ana',
      'ANÁ',
      'Ana Gómez',
      'ana-gomez',
      'anagomez',
      'Gomez',
      'Luna',
      'lúcas',
      'Tito',
      'Ernesto Paz',
      'ernestopaz',
      'Lu\u200Bcas',
    ];
    for (const name of names) {
      for (const text of [
        `algo raro ${form} ${name}`,
        `${name} ${form}, algo raro`,
        `${form} Fulano y ${name}, algo raro`,
      ]) {
        expect(plain(sent(text)), text).not.toMatch(NAME_WORDS);
        expect(plain(scrubParticipantNames(text, allNames, directors)), text).not.toMatch(
          NAME_WORDS
        );
      }
    }
  });

  const scrub = (text: string, name: string) =>
    scrubParticipantNames(text, [name], ['Pablo Juan Perez']);

  it('removes the plural of a name word', () => {
    expect(scrub('dos Anas y unos Gómezes raros', 'Ana Gomez')).not.toMatch(/ana|g[oó]mez/i);
  });

  it('removes words of a name written together', () => {
    const name = 'Ana María Gómez';

    expect(scrub('raro anamaria anagomez mariagomez anamariagomez', name)).toBe('raro');
    expect(scrub('raro gomezana', name)).toBe('raro gomezana');
  });

  it('removes a name written apart', () => {
    expect(scrub('algo raro, Juan Pablo', 'juanpablo')).not.toMatch(/juan|pablo/i);
    expect(scrub('algo de Pablo Juan Perez', 'pablojuan')).toBe('algo de Pablo Juan Perez');
  });

  it('leaves other text as typed', () => {
    const text = '¿Algo raro, tipo Hitchcock?';

    expect(read(text)).toEqual({ ...nothing, text });
    expect(sent(text)).toBe(text);
  });
});
