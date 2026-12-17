'use server';

import { z } from 'zod';
import {
  getStreamingProviderOptions,
  getUserWatchPrefs,
} from '@/lib/api/watch-availability';
import { isWatchCountry } from '@/lib/watch-countries';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

const countrySchema = z.string().refine(isWatchCountry, {
  error: 'Elegí un país de la lista',
});

/**
 * Services a member can pick in `country`, for the profile dialog. Returns
 * `options`, `tmdbAvailable` (false when TMDB's list failed: options are then
 * the stored ones only, incomplete) and `savedIds` (the member's saved
 * services, from the database, not the session cookie).
 */
export async function getStreamingProviderOptionsAction(country: string) {
  return serverAction(
    {
      name: 'getStreamingProviderOptionsAction',
      fallback: 'No pudimos cargar los servicios.',
    },
    async () => {
      const session = await requireUser();

      const parsed = countrySchema.safeParse(country);
      if (!parsed.success) {
        throw new AppError('Elegí un país de la lista');
      }

      const [{ options, tmdbAvailable }, prefs] = await Promise.all([
        getStreamingProviderOptions(parsed.data),
        getUserWatchPrefs(session.user.id),
      ]);
      return { options, tmdbAvailable, savedIds: prefs.providerIds };
    }
  );
}
