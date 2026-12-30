import { normalizeText } from './normalize';
import { THEMES, type ThemeId } from './themes';
import {
  BEFORE_DIRECTOR,
  byWord,
  COMMON_WORD_NAMES,
  COUNTRY_PHRASES,
  COUNTRY_WORDS,
  DECADE_WORDS,
  FILLER_WORDS,
  GENRE_PHRASES,
  GENRE_WORDS,
  REGIONS,
  STOP_WORDS,
  THEME_PHRASES,
} from './words';

/** What a text says, before it is checked against the database. */
export type Found = {
  /** English TMDB genre names. */
  genres: string[];
  countries: string[];
  /** First years. */
  decades: number[];
  themes: ThemeId[];
  director: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  minMinutes: number | null;
  maxMinutes: number | null;
};

export type ParsedQuery = {
  /** Words read exactly, from the clauses with no negation. */
  read: Found;
  /** Likely typos: one letter off, in a long word. Only a fallback. */
  guesses: Pick<Found, 'genres' | 'countries' | 'director'>;
  /** What a simple form ruled out. No filter may bring it back, the model's included. */
  excluded: Excluded;
  /** A negation or dislike outside the simple forms: only the model can tell what it rejects. */
  delicate: boolean;
  /** Something was left over, or matched only by a typo guess. */
  unread: boolean;
  /** The codes of each country or region named. */
  countryGroups: string[][];
  /** Years or minutes the wrong way round, so left out of `read`. */
  badRange: boolean;
};

type Excluded = Pick<Found, 'genres' | 'countries' | 'decades' | 'themes'> & {
  directors: string[];
  /** Years or age ("que no sea vieja"). */
  years: boolean;
  length: boolean;
};

export type ParseOptions = {
  /** Director names, most films first: it wins a shared last name. */
  directors: string[];
  year?: number;
};

const emptyFound = (): Found => ({
  genres: [],
  countries: [],
  decades: [],
  themes: [],
  director: null,
  yearFrom: null,
  yearTo: null,
  minMinutes: null,
  maxMinutes: null,
});

/** Damerau-Levenshtein distance: a swap of two letters counts as one. */
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1])
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** The closest word with the same first letter, for words of five letters or more. */
function closest(word: string, list: Iterable<string>) {
  if (word.length < 5 || STOP_WORDS.has(word) || FILLER_WORDS.has(word)) return null;
  const max = word.length >= 8 ? 2 : 1;
  let best: { word: string; distance: number } | null = null;
  for (const other of list) {
    if (other[0] !== word[0] || Math.abs(other.length - word.length) > max) continue;
    const d = distance(word, other);
    if (d <= max && (!best || d < best.distance)) best = { word: other, distance: d };
  }
  return best;
}

/** A typo guess the app may use without the model. */
const isLikely = (word: string, match: { distance: number }) =>
  word.length >= 6 && match.distance === 1;

const NUMBERS: Record<string, number> = {
  una: 1, dos: 2, tres: 3, cuatro: 4, media: 30, cuarto: 15, veinte: 20, diez: 10, cuarenta: 40,
};
const YEARS_AGO: Record<string, number> = { dos: 2, tres: 3, cuatro: 4, cinco: 5, diez: 10, veinte: 20 };

/** Minutes said in words, so "noventa minutos" is not read as the 1990s. */
const SPOKEN_MINUTES: Record<string, number> = {
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, 'ciento diez': 110, 'ciento veinte': 120, 'ciento treinta': 130,
  'ciento cincuenta': 150, 'ciento ochenta': 180,
};
const SPOKEN = new RegExp(` (${Object.keys(SPOKEN_MINUTES).join('|')}) (?=min(?:utos)? )`, 'g');

/** Groups: hours, what follows the hours, minutes. */
const AMOUNT =
  '(?:(?:(una|dos|tres|cuatro|\\d) )?horas?(?: y)?(?: (media|cuarto|veinte|diez|cuarenta|\\d\\d))?|(\\d{2,3}) ?min(?:utos)?)';

const LIMIT_WORDS =
  '(mas de|mas que|mas larg[ao]s? que|arriba de|menos de|pase de|pasen de|pasar de|supere|superen|exceda|excedan|como maximo|maximo|como mucho|a lo sumo|hasta|como minimo|minimo)';

/** "que dure menos de", "de más de". Only clauses with no negation get here. */
const LIMIT = new RegExp(
  `(?: que)?(?: sea| sean| dure| duren| dura| tenga| tengan)?(?: una| un| algo)?(?: de| que)? (?:de |dure |duren |dura )?${LIMIT_WORDS}(?: de)?(?: las| los)? ${AMOUNT}(?= )`,
  'g'
);

/** A limit said after the amount: "tres horas como máximo", "dos horas o más". */
const LIMIT_AFTER = new RegExp(
  ` ${AMOUNT} (como maximo|maximo|como mucho|a lo sumo|o menos|como minimo|minimo|o mas|para arriba|en adelante)(?= )`,
  'g'
);

/** An amount on its own: "de 2 horas", "80 minutos". */
const BARE_LENGTH = new RegExp(
  `(?: que)?(?: de| dure| duren| dura)? ${AMOUNT}(?= )`,
  'g'
);

/**
 * Words of negation or dislike. Outside a few simple forms, the parser reads
 * nothing from a phrase that has one. A false alarm only costs a model call, so
 * be generous.
 */
const MARKER = new RegExp(
  '\\b(?:no|ni|sin|nada|nunca|tampoco|jamas|excepto|salvo|cero|ningun[ao]?|evit\\w+|odi(?:o|a|as|an|amos|e|ar)|paso|prohib\\w+|niego|huyo|lejos|fuera|detest\\w+|aburr\\w+|aborre\\w+|embol\\w+|hart(?:[oa]s?|e|an|aron)|cans(?:e|o|a|an|aron|ad[oa]s?)|basta|en vez de|en lugar de|' +
    // "menos de dos horas" is a limit, not a rejection.
    'menos(?! de (?:las |los )?(?:(?:una |dos |tres |cuatro |\\d )?horas?|\\d{2,3} ?min)))\\b|' +
    // "poca sangre", but not "un poco de" or "que dure poco".
    '(?<!\\bun )\\bpoc[oa]s? (?!de\\b)\\w'
);

/** The simple form that says what it rejects. Read only when it ends the phrase. */
const EXCLUSION = /^(?:(?:que )?no sean? (?:de |en )?|sin |nada de |ni )(.+)$/;
/** Simple forms that set a maximum, wherever they are. */
const MAX_LENGTH = new RegExp(
  `^(?:que )?no (?:(?:dure|duren) mas de|mas de|(?:pase|pasen) de)(?: las| los)? ${AMOUNT}$`
);
const NOT_LONG = /^(?:que )?no (?:sean? )?(?:muy|tan|demasiado) larg[ao]s?$/;
const NO_TIME = /^(?:no tengo (?:mucho |tanto )?tiempo|(?:tengo |hay |con )?poco tiempo)$/;

const toMinutes = (hours?: string, extra?: string, minutes?: string) =>
  minutes
    ? Number(minutes)
    : (hours ? (NUMBERS[hours] ?? Number(hours)) : 1) * 60 +
      (extra ? (NUMBERS[extra] ?? Number(extra)) : 0);

const fullDecade = (digits: string) => {
  const n = Number(digits);
  if (n >= 100) return n;
  return n < 30 ? 2000 + n : 1900 + n;
};

const SHORT = ['corta', 'corto', 'cortas', 'cortos', 'cortita', 'cortito', 'cortitas', 'cortitos'];
const LONG = ['larga', 'largo', 'largas', 'largos', 'larguita', 'larguitas'];
const OLD = ['clasica', 'clasicas', 'clasico', 'clasicos', 'vieja', 'viejas', 'viejo', 'viejos', 'antigua', 'antiguas'];
const NEW = ['nueva', 'nuevas', 'nuevo', 'nuevos', 'reciente', 'recientes'];
const YEAR_WORDS = /^(?:(?:muy|tan|demasiado) )?(\w+)$/;

/** Minutes, "2hs" and "los ochenta" in digits, so every rule reads them the same way. */
const inDigits = (clause: string) =>
  ` ${clause} `
    .replace(/(\d) ?(?:hs|hrs|h)(?=\d| )/g, '$1 horas ')
    .replace(SPOKEN, (_match, words: string) => ` ${SPOKEN_MINUTES[words]} `)
    .replace(/ (los|anos) dos mil(?= )/g, ' $1 2000')
    .replace(/ (antes|despues) del dos mil(?= )/g, ' $1 del 2000')
    .replace(/ (los|anos) ([a-z]+)(?= )/g, (match, article: string, word: string) =>
      DECADE_WORDS.has(word) ? ` ${article} ${DECADE_WORDS.get(word)}` : match
    )
    .replace(/\s+/g, ' ')
    .trim();

/** "2,5 horas" in minutes, before its comma ends a clause. */
const decimalHours = (text: string) =>
  text.replace(
    /(\d+)[.,](\d+) ?(?:horas?|hs|hrs|h)\b/gi,
    (_match, whole: string, part: string) =>
      `${Math.round(Number(`${whole}.${part}`) * 60)} minutos`
  );

/** The value of a phrase. Not `map[key]`: the key is what a member typed. */
const lookup = <T>(map: Record<string, T>, key: string) =>
  Object.hasOwn(map, key) ? map[key] : undefined;

/** Drops both ends of a range that cannot be. */
export function consistent<
  T extends Pick<Found, 'yearFrom' | 'yearTo' | 'minMinutes' | 'maxMinutes'>,
>(found: T): T {
  const years = found.yearFrom !== null && found.yearTo !== null && found.yearFrom > found.yearTo;
  const length =
    found.minMinutes !== null &&
    found.maxMinutes !== null &&
    found.minMinutes > found.maxMinutes;
  return {
    ...found,
    ...(years && { yearFrom: null, yearTo: null }),
    ...(length && { minMinutes: null, maxMinutes: null }),
  };
}

/**
 * Reads filters from a phrase in Argentine Spanish. Pure: no model, no database.
 * Each rule removes the words it reads, so the next one cannot read them again.
 */
export function parseQuery(
  input: string,
  { directors, year = new Date().getUTCFullYear() }: ParseOptions
): ParsedQuery {
  const read = emptyFound();
  const guesses: ParsedQuery['guesses'] = { genres: [], countries: [], director: null };
  const leftover: string[] = [];
  let fuzzy = false;
  const excluded: Excluded = {
    genres: [],
    countries: [],
    decades: [],
    themes: [],
    directors: [],
    years: false,
    length: false,
  };
  const countryGroups: string[][] = [];
  let limit: number | null = null;
  let s = '';

  const add = <T>(list: T[], value: T) => {
    if (!list.includes(value)) list.push(value);
  };
  const addCountries = (codes: string[]) => {
    countryGroups.push(codes);
    codes.forEach((code) => add(read.countries, code));
  };
  /** Runs `fn` for every match and takes the words out. */
  const eat = (re: RegExp, fn: (...groups: string[]) => void = () => {}) => {
    s = s.replace(re, (_match, ...groups: string[]) => {
      fn(...groups);
      return ' | ';
    });
  };

  const themeWords = byWord(
    Object.fromEntries(
      (Object.keys(THEMES) as ThemeId[]).map((id) => [id, THEMES[id].words])
    ) as Record<ThemeId, string>
  );
  const filterWords = [...GENRE_WORDS.keys(), ...COUNTRY_WORDS.keys()];

  const fullNames = new Map<string, string>();
  const lastNames = new Map<string, string>();
  const namesakes = new Map<string, string[]>();
  for (const name of directors) {
    // A name in another alphabet normalizes to nothing and can never be typed here.
    const key = normalizeText(name);
    if (!key) continue;
    if (!fullNames.has(key)) fullNames.set(key, name);
    const last = key.split(' ').at(-1)!;
    namesakes.set(last, [...(namesakes.get(last) ?? []), name]);
    if (!lastNames.has(last) && !COMMON_WORD_NAMES.has(last)) lastNames.set(last, name);
  }

  /** Records what one side of "ni" or "o" names. False when it is not one known thing. */
  const rejects = (text: string) => {
    const part = text.replace(/^(?:(?:de|en) )?(?:(?:el|la|los|las) )?/, '');
    const word = YEAR_WORDS.exec(part)?.[1] ?? '';
    const decade = /^(?:anos )?(\d{4}|\d0)s?$/.exec(part)?.[1];
    const theme = lookup<ThemeId>(THEME_PHRASES, part) ?? themeWords.get(part);
    const genre = lookup(GENRE_PHRASES, part) ?? GENRE_WORDS.get(part);
    const country = lookup(COUNTRY_PHRASES, part) ?? COUNTRY_WORDS.get(part);
    const region = REGIONS.get(part);
    const director = fullNames.get(part);

    if (decade && fullDecade(decade) % 10 === 0) excluded.decades.push(fullDecade(decade));
    else if (decade || /^(?:antes del?|despues del?|desde|hasta) /.test(part)) excluded.years = true;
    else if (DECADE_WORDS.has(part)) excluded.decades.push(DECADE_WORDS.get(part)!);
    else if (genre) excluded.genres.push(genre);
    else if (country) excluded.countries.push(country);
    else if (region) excluded.countries.push(...region);
    else if (theme) excluded.themes.push(theme);
    else if (director) excluded.directors.push(director);
    else if (lastNames.has(part)) excluded.directors.push(...namesakes.get(part)!);
    else if (OLD.includes(word) || NEW.includes(word)) excluded.years = true;
    else if (LONG.includes(word) || SHORT.includes(word)) excluded.length = true;
    else return false;
    return true;
  };

  /** "no más de dos horas", "no muy larga", "no tengo mucho tiempo". */
  const limits = (clause: string) => {
    const length = MAX_LENGTH.exec(clause);
    if (length) limit = toMinutes(length[1], length[2], length[3]);
    else if (NOT_LONG.test(clause)) limit = 120;
    else if (NO_TIME.test(clause)) limit = 100;
    else return false;
    excluded.length = true;
    return true;
  };

  /** "sin terror ni drama", when every thing is known. */
  const excludes = (clause: string) => {
    const things = EXCLUSION.exec(clause)?.[1].split(/ (?:ni|o) /);
    if (!things) return false;
    const before = structuredClone(excluded);
    if (things.every(rejects)) return true;
    Object.assign(excluded, before);
    return false;
  };

  let wishes = decimalHours(input)
    .split(/[,.;:!?¡¿()\n]+/)
    .flatMap((part) => normalizeText(part).split(/\b(?:pero|aunque)\b/))
    .map(inDigits)
    .filter((clause) => clause && !limits(clause));

  // A negation is read only at the very end: after it, "que no sea de terror,
  // suspenso o drama" goes on rejecting, and no rule tells that from a wish.
  const last = wishes.at(-1);
  if (last && MARKER.test(last)) {
    const tail = last.search(/ (?:que no|sin) /);
    const end = last.slice(tail + 1);
    if (excludes(last)) wishes.pop();
    else if (tail > 0 && (limits(end) || excludes(end))) wishes[wishes.length - 1] = last.slice(0, tail);
  }
  const delicate = wishes.some((clause) => MARKER.test(clause));
  if (delicate) {
    // Still worth keeping from the model's answer.
    wishes.forEach(excludes);
    wishes = [];
  }
  s = ` ${wishes.join(' | ')} `;

  // Phrases that would read as age or as a genre.
  eat(/ (?:mi|mis) (?:vieja|viejo|viejos|viejas)(?= )/g);
  eat(/ (?:nenes|chicos|ninos) malditos(?= )/g, () => leftover.push('malditos'));

  // Length. Limits first: "menos de dos horas" is not a bare amount.
  eat(/ (?:que )?dure poco(?= )/g, () => {
    read.maxMinutes = 100;
  });
  eat(LIMIT_AFTER, (hours, extra, minutes, words) => {
    const value = toMinutes(hours, extra, minutes);
    if (/minimo|mas|arriba|adelante/.test(words)) read.minMinutes = value;
    else read.maxMinutes = value;
  });
  eat(LIMIT, (words, hours, extra, minutes) => {
    const atLeast = words !== 'menos de' && /mas|arriba|pase|pasen|pasar|supere|exceda|minimo/.test(words);
    const value = toMinutes(hours, extra, minutes);
    if (atLeast) read.minMinutes = value;
    else read.maxMinutes = value;
  });
  eat(BARE_LENGTH, (hours, extra, minutes) => {
    const value = toMinutes(hours, extra, minutes);
    if (!minutes && value >= 150) read.minMinutes = 150;
    else read.maxMinutes = value;
  });

  // Places and eras that would read as "new" or "old".
  eat(/ (?:nueva (?:york|orleans|jersey|delhi|guinea|inglaterra|caledonia)|nuevo mexico|antigu[ao] (?:roma|grecia|egipto|china|testamento))(?= )/g, () =>
    leftover.push('lugar')
  );
  for (const [phrase, theme] of Object.entries(THEME_PHRASES)) {
    eat(new RegExp(` ${phrase}(?= )`, 'g'), () => add(read.themes, theme));
  }
  for (const [phrase, genre] of Object.entries(GENRE_PHRASES)) {
    eat(new RegExp(` ${phrase}(?= )`, 'g'), () => add(read.genres, genre));
  }
  for (const [phrase, code] of Object.entries(COUNTRY_PHRASES)) {
    eat(new RegExp(` ${phrase}(?= )`, 'g'), () => addCountries([code]));
  }

  // Directors by full name.
  for (const [key, name] of fullNames) {
    if (key.includes(' ') && s.includes(` ${key} `)) {
      read.director = name;
      s = s.replace(key, '|');
      break;
    }
  }

  // Length words, taken out so they do not count as unread.
  eat(new RegExp(` (?:${SHORT.join('|')})(?= )`, 'g'), () => {
    read.maxMinutes ??= 100;
  });
  eat(new RegExp(` (?:${LONG.join('|')})(?= )`, 'g'), () => {
    if (read.maxMinutes === null) read.minMinutes ??= 150;
  });

  // Years.
  eat(/ entre (\d{4}) y (\d{4})(?= )/g, (a, b) => {
    read.yearFrom = Number(a);
    read.yearTo = Number(b);
  });
  // "antes de los 80" stops before the decade; "después de los 80" starts after it.
  eat(
    / (antes de|anterior(?:es)? a|despues de|posterior(?:es)? a|a partir de|desde|hasta)(?:l| el)?( los)?( anos)? (\d{4}|\d0)s?(?= )/g,
    (op, los, anos, digits) => {
      const decade = Boolean(los || anos) || digits.length === 2;
      const first = fullDecade(digits);
      if (/^(?:antes|anterior)/.test(op)) read.yearTo = first - 1;
      else if (op === 'hasta') read.yearTo = decade ? first + 9 : first;
      else if (/^(?:despues|posterior)/.test(op)) read.yearFrom = decade ? first + 10 : first;
      else read.yearFrom = first;
    }
  );
  const since = (a: string) => {
    read.yearFrom = Number(a);
  };
  eat(/ (?:de |del )?(\d{4}) (?:para aca|en adelante)(?= )/g, since);
  eat(/ (?:de )?los (?:ultimos (\w+) anos)(?= )/g, (n) => {
    const years = YEARS_AGO[n] ?? Number(n);
    if (Number.isFinite(years)) read.yearFrom = year - years;
  });
  eat(/ (?:nueva|nuevas|reciente|recientes|de ahora)(?= )/g, () => {
    read.yearFrom = year - 5;
  });
  eat(/ (?:los )?dos mil(?= )/g, () => add(read.decades, 2000));
  eat(/ (?:clasica|clasicas|clasico|clasicos|vieja|viejas|viejo|antigua)(?= )/g, () => {
    if (!/ (19|20)?\d0s? /.test(s)) read.yearTo = 1979;
  });
  eat(/ (\d0)s? (?:u|o|y) (?:los )?(\d0)s?(?= )/g, (a, b) => {
    add(read.decades, fullDecade(a));
    add(read.decades, fullDecade(b));
  });
  eat(/ esta decada(?= )/g, () => add(read.decades, Math.floor(year / 10) * 10));
  eat(/ (?:los|anos|decada del?) (?:anos )?(\d{4}|\d0)s?(?= )/g, (y) => add(read.decades, fullDecade(y)));
  eat(/ (19|20)(\d\d)s?(?= )/g, (century, rest) => {
    read.yearFrom = Number(century + rest);
    read.yearTo = read.yearFrom;
  });

  // Word by word.
  const words = s.trim().split(/\s+/);

  words.forEach((word, i) => {
    if (word === '|') return;
    const decade = DECADE_WORDS.get(word);
    if (decade !== undefined) return add(read.decades, decade);
    const region = REGIONS.get(word);
    if (region) return addCountries(region);
    const genre = GENRE_WORDS.get(word);
    if (genre) return add(read.genres, genre);
    const country = COUNTRY_WORDS.get(word);
    if (country) return addCountries([country]);
    const theme = themeWords.get(word);
    if (theme) return add(read.themes, theme);

    const mayBeDirector =
      !read.director &&
      !guesses.director &&
      BEFORE_DIRECTOR.has(words[i - 1]) &&
      word.length > 3 &&
      !STOP_WORDS.has(word);
    if (mayBeDirector && lastNames.has(word)) {
      read.director = lastNames.get(word)!;
      return;
    }

    const typo = closest(word, filterWords);
    if (typo) {
      fuzzy = true;
      if (!isLikely(word, typo)) return;
      const guessedGenre = GENRE_WORDS.get(typo.word);
      if (guessedGenre) return add(guesses.genres, guessedGenre);
      return add(guesses.countries, COUNTRY_WORDS.get(typo.word)!);
    }
    if (mayBeDirector && !COMMON_WORD_NAMES.has(word) && !COMMON_WORD_NAMES.has(`${word}s`)) {
      const name = closest(word, lastNames.keys());
      if (name) {
        fuzzy = true;
        if (isLikely(word, name)) guesses.director = lastNames.get(name.word)!;
        return;
      }
    }
    if (word.length > 3 && !STOP_WORDS.has(word) && !FILLER_WORDS.has(word)) leftover.push(word);
  });

  // Ruled out wins, and the limit of a simple form over any other length.
  const keep = <T>(values: T[], out: T[]) => values.filter((value) => !out.includes(value));
  const allowed = (name: string | null) =>
    name && excluded.directors.includes(name) ? null : name;
  if (limit !== null) {
    read.maxMinutes = limit;
    read.minMinutes = null;
  }

  const checked = consistent({
    ...read,
    genres: keep(read.genres, excluded.genres),
    countries: keep(read.countries, excluded.countries),
    decades: keep(read.decades, excluded.decades),
    themes: keep(read.themes, excluded.themes),
    director: allowed(read.director),
  });

  return {
    read: checked,
    guesses: {
      genres: keep(guesses.genres, excluded.genres),
      countries: keep(guesses.countries, excluded.countries),
      director: allowed(guesses.director),
    },
    excluded,
    delicate,
    unread: fuzzy || leftover.length > 0,
    countryGroups,
    badRange: (['yearFrom', 'yearTo', 'minMinutes', 'maxMinutes'] as const).some(
      (key) => checked[key] !== read[key]
    ),
  };
}

/** What the parser alone found: the exact words plus the likely typos. */
export function parserFound({ read, guesses }: Pick<ParsedQuery, 'read' | 'guesses'>): Found {
  return {
    ...read,
    genres: [...new Set([...read.genres, ...guesses.genres])],
    countries: [...new Set([...read.countries, ...guesses.countries])],
    director: read.director ?? guesses.director,
  };
}

/** True when nothing at all was read. */
export function isEmpty(found: Found) {
  return Object.values(found).every((value) =>
    Array.isArray(value) ? value.length === 0 : value === null
  );
}
