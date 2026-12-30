import {
  cutWords,
  splitWords,
  startsAt,
  wordsOf,
  type SearchParticipant,
} from './participant-names';
import { GLUE_WORDS } from './words';

/**
 * The words that set MAM's own filters, read inside the app and removed before
 * the parser runs. Pure: no model, no database.
 */

/** "que no vi", "que no haya visto", "sin ver". */
const HIDE_SEEN =
  /(?<= )(?:(?:que )?(?:yo )?(?:(?:todavia|aun) )?(?:no|nunca) (?:(?:todavia|aun) )?(?:me )?(?:(?:la|las|lo|los) )?(?:vi|vimos|haya visto|hayamos visto|he visto)(?: todavia| aun)?|sin ver(?:la|las|lo|los)?)(?= )/g;

/** "en mis servicios", "que tenga en mis servicios". */
const MY_SERVICES = /(?<= )(?:que )?(?:(?:tenga|tengan|este|esten) )?en mis servicios(?= )/g;

/** "las que votó X", "las que eligió X", "de la lista de X": the names come next. */
const PICKED_BY =
  /(?<= )(?:(?:la|las|los) )?(?:que (?:voto|votaron|eligio|eligieron)|de la lista de)(?= )/g;

export function readMamWords(
  input: string,
  participants: SearchParticipant[],
) {
  const words = splitWords(input).map(({ word }) => word);
  const joined = ` ${words.join(' ')} `;
  const cut = new Set<number>();

  /** Index of the word that starts at `offset` of `joined`. */
  const indexAt = (offset: number) => joined.slice(0, offset).split(' ').length - 2;
  /** Takes out every match and returns where each one ends. */
  const take = (pattern: RegExp) =>
    [...joined.matchAll(pattern)].map((match) => {
      const first = indexAt(match.index);
      const end = first + match[0].split(' ').length;
      for (let i = first; i < end; i++) cut.add(i);
      return end;
    });

  const hideSeen = take(HIDE_SEEN).length > 0;
  const myServices = take(MY_SERVICES).length > 0;

  const names = participants.flatMap(({ slug, names }) =>
    names.map((name) => ({ slug, parts: wordsOf(name) }))
  );
  /** The longest member name starting at `index`. */
  const nameAt = (index: number) =>
    names
      .filter(({ parts }) => startsAt(words, index, parts))
      .sort((a, b) => b.parts.length - a.parts.length)[0];

  const picked = new Set<string>();
  for (let index of take(PICKED_BY)) {
    while (index < words.length && !cut.has(index)) {
      const name = nameAt(index);
      // An unknown name is ignored: it filters nothing and goes nowhere.
      if (!name && GLUE_WORDS.has(words[index])) break;
      if (name) picked.add(name.slug);
      const end = index + (name?.parts.length ?? 1);
      for (; index < end; index++) cut.add(index);
      // "las que votó Ana y Luna"
      if (!['y', 'o'].includes(words[index]) || !nameAt(index + 1)) break;
      cut.add(index++);
    }
  }

  const text = cutWords(input, cut);
  return {
    hideSeen,
    myServices,
    participants: [...picked],
    /** What is left for the parser. */
    text,
  };
}
