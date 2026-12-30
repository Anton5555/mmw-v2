import { z } from 'zod';
import { MOVIE_LENGTHS, type MovieFilters } from '@/lib/movie-filters';

// The limit only stops an oversized query; no real search gets near it.
const names = z.array(z.string()).max(100);
const year = z.number().int().min(1870).max(2100).nullable();
const minutes = z.number().int().min(1).max(900).nullable();

export const movieFiltersSchema: z.ZodType<MovieFilters> = z.object({
  genres: names,
  countries: names,
  decades: z.array(z.string().regex(/^\d{4}$/)).max(100),
  length: z.enum(MOVIE_LENGTHS).nullable(),
  themes: names,
  directors: names,
  yearFrom: year,
  yearTo: year,
  minMinutes: minutes,
  maxMinutes: minutes,
});
