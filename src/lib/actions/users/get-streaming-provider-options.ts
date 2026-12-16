'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import {
  getStreamingProviderOptions,
  getUserWatchPrefs,
  type StreamingProviderOption,
} from '@/lib/api/watch-availability';
import { isWatchCountry } from '@/lib/watch-countries';

const countrySchema = z.string().refine(isWatchCountry, {
  error: 'Elegí un país de la lista',
});

export type StreamingProviderOptionsResult =
  | {
      ok: true;
      options: StreamingProviderOption[];
      /** False when TMDB's list failed: options are then the stored ones only (incomplete). */
      tmdbAvailable: boolean;
      /** Services the member has saved (from the database, not the session cookie). */
      savedIds: number[];
    }
  | { ok: false; error: string };

/** Services a member can pick in `country`, for the profile dialog. */
export async function getStreamingProviderOptionsAction(
  country: string
): Promise<StreamingProviderOptionsResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return { ok: false, error: 'No autorizado' };

  const parsed = countrySchema.safeParse(country);
  if (!parsed.success) {
    return { ok: false, error: 'Elegí un país de la lista' };
  }

  try {
    const [{ options, tmdbAvailable }, prefs] = await Promise.all([
      getStreamingProviderOptions(parsed.data),
      getUserWatchPrefs(session.user.id),
    ]);
    return { ok: true, options, tmdbAvailable, savedIds: prefs.providerIds };
  } catch (error) {
    console.error('Streaming provider options failed:', error);
    return { ok: false, error: 'No pudimos cargar los servicios.' };
  }
}
