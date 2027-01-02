import { z } from 'zod';
import { FAVORITE_LIMITS, NOTE_MAX_LENGTH } from '@/lib/favorites';

const movieIdSchema = z.number().int().positive();

/** `position` is 1-based; the server clamps it to the list's limit. */
export const placeFavoriteInputSchema = z.object({
  movieId: movieIdSchema,
  list: z.enum(['PODIUM', 'RUNNER_UP']),
  position: z.number().int().min(1).max(FAVORITE_LIMITS.RUNNER_UP),
});
export type PlaceFavoriteInput = z.infer<typeof placeFavoriteInputSchema>;

export const removeFavoriteInputSchema = z.object({ movieId: movieIdSchema });
export type RemoveFavoriteInput = z.infer<typeof removeFavoriteInputSchema>;

/** An empty note clears it. */
export const setFavoriteNoteInputSchema = z.object({
  movieId: movieIdSchema,
  note: z
    .string()
    .trim()
    .max(NOTE_MAX_LENGTH)
    .transform((note) => note || null),
});
export type SetFavoriteNoteInput = z.input<typeof setFavoriteNoteInputSchema>;
