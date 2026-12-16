import { z } from 'zod';

// MAM movie query validation schema - simplified
export const mamMovieQuerySchema = z.object({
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
  // Accept both array and string for genre filter
  genre: z.preprocess(
    (val) => {
      if (Array.isArray(val)) {
        return val.join(',');
      }
      return val;
    },
    z.string().optional()
  ),
  // Accept both array and string for director filter
  director: z.preprocess(
    (val) => {
      if (Array.isArray(val)) {
        return val.join(',');
      }
      return val;
    },
    z.string().optional()
  ),
  // Accept both array and string for country filter (country codes)
  country: z.preprocess(
    (val) => {
      if (Array.isArray(val)) {
        return val.join(',');
      }
      return val;
    },
    z.string().optional()
  ),
  // Only streaming available to this member. Prefs come from the page, never the session.
  watch: z
    .object({
      country: z.string(),
      providerIds: z.array(z.number().int()),
      scope: z.enum(['pais', 'servicios']),
    })
    .optional(),
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(20),
  // Movies to leave out (the member's own seen ids, for "Ocultar las que vi")
  excludeMovieIds: z.array(z.number().int()).optional(),
});

export type MamMovieQuery = z.infer<typeof mamMovieQuerySchema>;

// MAM movie with picks type for API responses
const mamMovieWithPicksSchema = z.object({
  id: z.number(),
  title: z.string(),
  originalTitle: z.string(),
  originalLanguage: z.string(),
  releaseDate: z.date(),
  letterboxdUrl: z.string(),
  imdbId: z.string(),
  posterUrl: z.string(),
  // Country display names (for UI labels)
  countries: z.array(z.string()).optional(),
  // Country ISO codes (for flags, filters, etc.)
  countryCodes: z.array(z.string()).optional(),
  picks: z.array(
    z.object({
      id: z.number(),
      participantId: z.number(),
      score: z.number(),
      review: z.string().nullable(),
      isSpecialMention: z.boolean(),
      createdAt: z.date(),
      participant: z.object({
        id: z.number(),
        displayName: z.string(),
        slug: z.string(),
        userId: z.string().nullable().optional(),
        user: z.object({
          image: z.string().nullable(),
          name: z.string().nullable(),
        }).nullable().optional(),
      }),
    })
  ),
  averageScore: z.number().optional(),
  totalPicks: z.number().optional(),
  totalPoints: z.number().optional(),
  rank: z.number().optional(),
});

export type MamMovieWithPicks = z.infer<typeof mamMovieWithPicksSchema>;
