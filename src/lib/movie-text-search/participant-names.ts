import { GLUE_WORDS } from './words';

/**
 * Member names, which never leave the app: they are taken out of any text
 * before it reaches the model. Pure.
 */

export type SearchParticipant = {
  slug: string;
  /** Every way the member is named: display name, slug and linked user's name. */
  names: string[];
};

/** A word as typed, with the invisible characters that can hide inside one. */
const WORD = /[\p{L}\p{M}\p{N}\p{Cf}]+/gu;

/** Lower case, no accents. Unlike `normalizeText`, it keeps every alphabet. */
const fold = (word: string) =>
  word
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase();

export const splitWords = (text: string) =>
  [...text.matchAll(WORD)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    word: fold(match[0]),
  }));

export const wordsOf = (text: string) => splitWords(text).map(({ word }) => word);

/** True when `words` has `phrase` starting at `index`. */
export const startsAt = (words: string[], index: number, phrase: string[]) =>
  phrase.length > 0 && phrase.every((word, i) => words[index + i] === word);

/** Parts of a full name that are no name on their own. */
const PARTICLES = new Set(['da', 'de', 'del', 'di', 'el', 'la', 'las', 'los', 'van', 'von', 'y']);

/** `text` without the words at `cut`, or nothing when only glue words stay. */
export function cutWords(text: string, cut: Set<number>) {
  if (cut.size === 0) return text;
  const words = splitWords(text);
  if (words.every(({ word }, i) => cut.has(i) || GLUE_WORDS.has(word))) return '';
  let kept = '';
  let from = 0;
  words.forEach(({ start, end }, i) => {
    if (!cut.has(i)) return;
    kept += text.slice(from, start);
    from = end;
  });
  return (kept + text.slice(from)).replace(/ {2,}/g, ' ').trim();
}

/** Marks in `indexes` every word of every occurrence of `phrase`. */
function mark(words: string[], phrase: string[], indexes: Set<number>) {
  words.forEach((_word, i) => {
    if (startsAt(words, i, phrase)) phrase.forEach((_part, j) => indexes.add(i + j));
  });
}

/** True when `word` is two or more of `parts`, in their order, written together. */
function isJoinOf(word: string, parts: string[]) {
  // For each start of `word` that the parts spell, how many of them it takes.
  const spelled = new Map([[0, 0]]);
  for (const part of parts) {
    for (const [length, count] of Array.from(spelled)) {
      if (!word.startsWith(part, length)) continue;
      const end = length + part.length;
      spelled.set(end, Math.max(count + 1, spelled.get(end) ?? 0));
    }
  }
  return (spelled.get(word.length) ?? 0) >= 2;
}

/** Marks consecutive words that spell `name` when written together ("Juan Pablo"). */
function markApart(words: string[], name: string, indexes: Set<number>) {
  words.forEach((_word, first) => {
    let joined = '';
    for (let i = first; i < words.length; i++) {
      joined += words[i];
      if (!name.startsWith(joined)) return;
      if (joined === name && i > first) {
        for (let j = first; j <= i; j++) indexes.add(j);
      }
    }
  });
}

/**
 * The text without any word of any member's name. A director's full name stays,
 * even when a member shares a word of it.
 */
export function scrubParticipantNames(text: string, names: string[], directors: string[]) {
  const words = wordsOf(text);
  const named = new Set<number>();
  for (const name of names) {
    const parts = wordsOf(name);
    mark(words, parts, named);
    words.forEach((word, i) => {
      if (isJoinOf(word, parts)) named.add(i);
    });
    for (const part of parts) {
      if (part.length < 2 || PARTICLES.has(part)) continue;
      // Plurals too: "las Anas".
      for (const form of [part, `${part}s`, `${part}es`]) mark(words, [form], named);
      markApart(words, part, named);
    }
  }
  const directorWords = new Set<number>();
  for (const director of directors) {
    const parts = wordsOf(director);
    if (parts.length > 1) mark(words, parts, directorWords);
  }
  return cutWords(text, new Set([...named].filter((i) => !directorWords.has(i))));
}
