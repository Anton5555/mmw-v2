/** What the seed, the runner and the tests agree on. All names are invented. */

/** Every seeded name and title carries it, so a leak of club data is visible. */
export const MARKER = 'Zorzalia';

/** Test password of the seeded members. It only exists in throwaway databases. */
export const PASSWORD = 'zorzalia-test-password';

export const SERVERS = {
  /** IMDB LTA `RATING_OPEN` with an open lote; an event today. */
  season: { now: '2026-12-15T12:00:00-03:00', database: 'mmw_e2e_season_test' },
  /** IMDB LTA `RATING_CLOSED`; events only in January; an open list. */
  yearEnd: { now: '2026-12-30T12:00:00-03:00', database: 'mmw_e2e_yearend_test' },
} as const;

export type ServerName = keyof typeof SERVERS;

const member = (id: string, firstName: string) => ({
  id,
  name: `${firstName} ${MARKER}`,
  email: `${id}@zorzalia.test`,
});

export const MEMBERS = {
  /** Season: votes missing in the open lote. */
  abril: member('abril', 'Abril'),
  /** Season: finished the open lote. */
  bruno: member('bruno', 'Bruno'),
  /** Admin. */
  nadia: member('nadia', 'Nadia'),
  /** Year end: added nothing to the open list. */
  clara: member('clara', 'Clara'),
  /** Year end: nothing pending. */
  dante: member('dante', 'Dante'),
  /** Rates movies and has a ballot in both Oscalos editions. */
  emma: member('emma', 'Emma'),
  fabio: member('fabio', 'Fabio'),
  gael: member('gael', 'Gael'),
} as const;

export type MemberKey = keyof typeof MEMBERS;

/** The saved sessions: who signs in on which server. */
export const SESSIONS: readonly [ServerName, MemberKey][] = [
  ['season', 'abril'],
  ['season', 'bruno'],
  ['season', 'emma'],
  ['season', 'nadia'],
  ['yearEnd', 'clara'],
  ['yearEnd', 'dante'],
];

/** Movies are created in order, so these are their ids too. */
export const movieTitle = (id: number) =>
  `Película ${MARKER} ${String(id).padStart(2, '0')}`;

export const EVENTS = {
  today: `Reunión ${MARKER} de hoy`,
  later: `Cena ${MARKER}`,
  january: `Función ${MARKER} de enero`,
  januaryBirthday: `Cumpleaños ${MARKER}`,
};

export const LISTS = {
  published: `Lista ${MARKER} de invierno`,
  open: `Lista ${MARKER} abierta`,
};

/**
 * Movie 41 is rated by three members and not by Abril: 7, 7 and 8. No member
 * may see that average while the season is open; the admin does.
 */
export const HIDDEN_AVERAGE_MOVIE = 41;

/** The movies of the two season lotes, by id. */
export const LOTES = [
  [41, 42, 43, 44, 45, 46],
  [47, 48, 49, 50],
];

type Score = [MemberKey, number, number];

/** IMDB LTA scores of the season: member, movie, score. */
export const SEASON_SCORES: Score[] = [
  ['emma', HIDDEN_AVERAGE_MOVIE, 7],
  ['fabio', HIDDEN_AVERAGE_MOVIE, 7],
  ['gael', HIDDEN_AVERAGE_MOVIE, 8],
  ['abril', 42, 4],
  ['emma', 42, 9],
  ['fabio', 42, 8],
  ['abril', 43, 5],
  ['gael', 43, 9],
  ['abril', 47, 4],
  ['emma', 47, 9],
  ['bruno', 47, 6],
  ['bruno', 48, 6],
  ['bruno', 49, 6],
];

/**
 * Raters who only exist in the season, so the club's counts are numbers no
 * page shows by chance. Each gives these scores.
 */
export const EXTRA_RATERS = 73;
export const EXTRA_SCORES: [movieId: number, score: number][] = [
  [44, 9],
  [45, 9],
  [46, 9],
  [48, 8],
  [50, 8],
];

const clubScores = [
  ...SEASON_SCORES.map(([, movieId, score]) => ({ movieId, score })),
  ...EXTRA_SCORES.flatMap(([movieId, score]) =>
    Array.from({ length: EXTRA_RATERS }, () => ({ movieId, score }))
  ),
];

const average = (scores: { score: number }[]) =>
  scores.reduce((sum, { score }) => sum + score, 0) / scores.length;

/**
 * Count and average of the whole club and of each lote. Every movie has the
 * same genre, country and decade, so those add up to the whole club too.
 */
export const CLUB_FIGURES = [
  clubScores,
  ...LOTES.map((movies) => clubScores.filter(({ movieId }) => movies.includes(movieId))),
].map((scores) => ({ count: scores.length, average: average(scores) }));

/** Abril's own average, which her stats do show. */
export const ABRIL_AVERAGE = average(
  SEASON_SCORES.filter(([member]) => member === 'abril').map(([, , score]) => ({ score }))
);
