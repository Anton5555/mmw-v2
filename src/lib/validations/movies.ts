import { z } from 'zod';

export const tmdbSearchQuerySchema = z.string().trim().min(3).max(100);

export const tmdbIdSchema = z.number().int().positive();
