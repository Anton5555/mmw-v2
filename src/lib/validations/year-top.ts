import { z } from 'zod';

// YearTop movie query validation schema
export const yearTopMovieQuerySchema = z.object({
  year: z.number().int().positive(),
  pickType: z.union([
    z.enum(['TOP_10', 'BEST_SEEN', 'WORST_3']),
    z.literal('BEST_AND_WORST'), // Virtual pickType for movies in both TOP_10 and WORST_3
  ]),
  title: z.string().optional(),
  imdb: z.string().optional(),
  // Accept both array and string for backward compatibility
  participants: z.preprocess(
    (val) => {
      if (Array.isArray(val)) {
        return val.join(',');
      }
      return val;
    },
    z.string().optional()
  ),
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(30),
});

export type YearTopMovieQuery = z.infer<typeof yearTopMovieQuerySchema>;

// YearTop movie with picks type for API responses
const yearTopMovieWithPicksSchema = z.object({
  id: z.number(),
  title: z.string(),
  originalTitle: z.string(),
  originalLanguage: z.string(),
  releaseDate: z.date(),
  letterboxdUrl: z.string(),
  imdbId: z.string(),
  posterUrl: z.string(),
  picks: z.array(
    z.object({
      id: z.number(),
      participantId: z.number(),
      year: z.number(),
      pickType: z.enum(['TOP_10', 'BEST_SEEN', 'WORST_3']),
      isTopPosition: z.boolean(),
      createdAt: z.date(),
      participant: z.object({
        id: z.number(),
        displayName: z.string(),
        slug: z.string(),
        userId: z.string().nullable().optional(),
        user: z
          .object({
            image: z.string().nullable(),
            name: z.string().nullable(),
          })
          .nullable()
          .optional(),
      }),
    })
  ),
  totalPoints: z.number().optional(),
});

export type YearTopMovieWithPicks = z.infer<typeof yearTopMovieWithPicksSchema>;

// YearTop summary type for displaying all year-top appearances of a movie
const yearTopSummaryItemSchema = z.object({
  year: z.number(),
  pickType: z.enum(['TOP_10', 'BEST_SEEN', 'WORST_3']),
  totalPoints: z.number(),
  picksCount: z.number(),
  picks: z.array(
    z.object({
      id: z.number(),
      participantId: z.number(),
      year: z.number(),
      pickType: z.enum(['TOP_10', 'BEST_SEEN', 'WORST_3']),
      isTopPosition: z.boolean(),
      createdAt: z.date(),
      participant: z.object({
        id: z.number(),
        displayName: z.string(),
        slug: z.string(),
        userId: z.string().nullable().optional(),
        user: z
          .object({
            image: z.string().nullable(),
            name: z.string().nullable(),
          })
          .nullable()
          .optional(),
      }),
    })
  ),
});

export type YearTopSummaryItem = z.infer<typeof yearTopSummaryItemSchema>;

// Submissions (members build their own list while a season is open)
const yearSchema = z.number().int().min(2000).max(2100);
const submissionPickTypeSchema = z.enum(['TOP_10', 'BEST_SEEN', 'WORST_3']);

export const seasonYearInputSchema = z.object({ year: yearSchema });
export type SeasonYearInput = z.infer<typeof seasonYearInputSchema>;

export const openSeasonInputSchema = z.object({
  year: yearSchema,
  closesAt: z.coerce.date().nullable().optional(),
});
export type OpenSeasonInput = z.input<typeof openSeasonInputSchema>;

export const seasonDeadlineInputSchema = z.object({
  year: yearSchema,
  closesAt: z.coerce.date().nullable(),
});
export type SeasonDeadlineInput = z.input<typeof seasonDeadlineInputSchema>;

export const yearTopPickInputSchema = z.object({
  year: yearSchema,
  movieId: z.number().int().positive(),
  pickType: submissionPickTypeSchema,
});
export type YearTopPickInput = z.infer<typeof yearTopPickInputSchema>;

export const yearTopMovePickInputSchema = yearTopPickInputSchema.extend({
  direction: z.enum(['up', 'down']),
});
export type YearTopMovePickInput = z.infer<typeof yearTopMovePickInputSchema>;

/** `position` is ignored for BEST_SEEN. `from` is the list a drag started in (omitted for Borrador). */
export const yearTopPlacePickInputSchema = yearTopPickInputSchema.extend({
  position: z.number().int().min(1).max(10),
  from: submissionPickTypeSchema.optional(),
});
export type YearTopPlacePickInput = z.infer<typeof yearTopPlacePickInputSchema>;

export const yearTopDraftInputSchema = z.object({
  year: yearSchema,
  movieId: z.number().int().positive(),
});
export type YearTopDraftInput = z.infer<typeof yearTopDraftInputSchema>;
