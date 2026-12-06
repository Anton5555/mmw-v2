import { z } from 'zod';

export const IMDB_LTA_MIN_NOMINATIONS = 25;
export const IMDB_LTA_MAX_NOMINATIONS = 50;

/** Last writable calendar day for nominations (inclusive), Argentina time (GMT−3). */
export const IMDB_LTA_NOMINATION_DEADLINE = '2026-11-06';
/** Late-window label shown while nominations are still writable. */
export const IMDB_LTA_NOMINATION_WINDOW_LABEL = 'Para los rezagados';
/** Spanish calendar label for the deadline, used in UI and server errors. */
export const IMDB_LTA_NOMINATION_DEADLINE_LABEL = '6 de noviembre';
export const IMDB_LTA_NOMINATION_DEADLINE_TZ =
  'America/Argentina/Buenos_Aires';

export type ImdbLtaNominationDeadlineTone =
  | 'default'
  | 'warning'
  | 'urgent'
  | 'passed';

const ART_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: IMDB_LTA_NOMINATION_DEADLINE_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function artCalendarDate(now: Date): string {
  return ART_DATE_FORMATTER.format(now);
}

export function isImdbLtaNominationDeadlinePassed(
  now: Date = new Date()
): boolean {
  return artCalendarDate(now) > IMDB_LTA_NOMINATION_DEADLINE;
}

export function getImdbLtaNominationDeadlineTone(
  now: Date = new Date()
): ImdbLtaNominationDeadlineTone {
  const today = artCalendarDate(now);
  if (today > IMDB_LTA_NOMINATION_DEADLINE) return 'passed';
  if (today >= '2026-10-24') return 'urgent';
  if (today >= '2026-10-17') return 'warning';
  return 'default';
}

/** Length of the one-shot bonus nomination window, counted from the moment an admin opens it. */
export const IMDB_LTA_BONUS_WINDOW_DAYS = 3;

export const IMDB_ID_REGEX =/^tt\d{7,8}$/;

export const lookupMovieQuerySchema = z.object({
  query: z
    .string()
    .trim()
    .min(1, { error: 'Ingresá un nombre o ID de IMDb' })
    .max(200, { error: 'La búsqueda es demasiado larga' }),
});

export type LookupMovieQuery = z.infer<typeof lookupMovieQuerySchema>;

/** Live typeahead suggestions (min 2 chars to avoid noisy queries). */
export const searchNominationsQuerySchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, { error: 'Ingresá al menos 2 caracteres' })
    .max(200, { error: 'La búsqueda es demasiado larga' }),
});

export type SearchNominationsQuery = z.infer<
  typeof searchNominationsQuerySchema
>;

export const movieIdSchema = z.object({
  movieId: z.number().int().positive(),
});

export type MovieIdInput = z.infer<typeof movieIdSchema>;

export const imdbLtaPhaseSchema = z.enum([
  'NOMINATION_OPEN',
  'NOMINATION_CLOSED',
  'RATING_OPEN',
  'RATING_CLOSED',
]);

export type ImdbLtaPhaseValue = z.infer<typeof imdbLtaPhaseSchema>;

export const updateImdbLtaPhaseSchema = z.object({
  phase: imdbLtaPhaseSchema,
});

export type UpdateImdbLtaPhaseInput = z.infer<typeof updateImdbLtaPhaseSchema>;

/** Minimum distinct-user ratings for a movie to qualify for the official ranking. */
export const IMDB_LTA_MIN_RATINGS_TO_QUALIFY = 5;

/** Movies per Telegram/site batch (also Telegram's album size limit). */
export const IMDB_LTA_BATCH_SIZE = 10;

/** Max re-queued (under-5) movies allowed in a single new batch. */
export const IMDB_LTA_BATCH_REQUEUE_CAP = 3;

/** Max times a movie may appear in batches before it stops re-queuing. */
export const IMDB_LTA_BATCH_MAX_APPEARANCES = 3;

/**
 * Skip re-queue when this fraction (or more) of active raters marked "No la vi".
 * Active raters = users who have submitted at least one IMDB LTA rating.
 */
export const IMDB_LTA_SKIP_REQUEUE_THRESHOLD = 0.7;

export const markNotSeenSchema = movieIdSchema;

export type MarkNotSeenInput = z.infer<typeof markNotSeenSchema>;

export const setWantToWatchSchema = z.object({
  movieId: z.number().int().positive(),
  pinned: z.boolean(),
});

export type SetWantToWatchInput = z.infer<typeof setWantToWatchSchema>;

export const imdbLtaRatingFilterSchema = z.enum([
  'pending',
  'mine_done',
  'not_seen',
  'want_to_watch',
]);

export type ImdbLtaRatingFilter = z.infer<typeof imdbLtaRatingFilterSchema>;

/** Legacy rate-page filter values still accepted in URLs. */
export const imdbLtaLegacyRatingFilterSchema = z.enum([
  'needs_votes',
  'enough_votes',
]);

export type ImdbLtaLegacyRatingFilter = z.infer<
  typeof imdbLtaLegacyRatingFilterSchema
>;

export const submitRatingSchema = z.object({
  movieId: z.number().int().positive(),
  score: z
    .number()
    .int({ error: 'El puntaje debe ser un número entero' })
    .min(0, { error: 'El puntaje mínimo es 0' })
    .max(10, { error: 'El puntaje máximo es 10' }),
});

export type SubmitRatingInput = z.infer<typeof submitRatingSchema>;

export const listRateableCandidatesSchema = z.object({
  filter: imdbLtaRatingFilterSchema.default('pending'),
  onlyShort: z.boolean().default(false),
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(30),
});

export type ListRateableCandidatesInput = z.infer<
  typeof listRateableCandidatesSchema
>;
