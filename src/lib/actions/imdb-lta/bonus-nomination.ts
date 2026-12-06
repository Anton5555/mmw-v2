'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  addBonusNomination,
  closeBonusNominationWindow,
  lookupBonusCandidate,
  openBonusNominationWindow,
  searchBonusCandidates,
  type BonusCandidate,
  type BonusCandidateLookup,
} from '@/lib/api/imdb-lta-bonus';
import {
  notifyBonusClosed,
  notifyBonusOpened,
} from '@/lib/api/imdb-lta-notifications';
import {
  lookupMovieQuerySchema,
  movieIdSchema,
  searchNominationsQuerySchema,
} from '@/lib/validations/imdb-lta';

// Production replaces thrown server action messages with React #441, so these
// return the error for the UI to show instead of throwing it.
type ActionResult<T> = ({ ok: true } & T) | { ok: false; error: string };

function failure(error: unknown, fallback: string): { ok: false; error: string } {
  return {
    ok: false,
    error: error instanceof Error && error.message ? error.message : fallback,
  };
}

function telegramDetail(error: unknown): string {
  return error instanceof Error && error.message ? `: ${error.message}` : '';
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new Error('No autorizado');
  }
  return session;
}

async function requireAdmin() {
  const session = await requireUser();
  if (session.user.role !== 'admin') {
    throw new Error('Solo admins pueden manejar la nominación extra');
  }
  return session;
}

function revalidateLta() {
  revalidatePath('/imdb-lta');
  revalidatePath('/imdb-lta/lote');
  revalidatePath('/imdb-lta/rate');
  revalidatePath('/imdb-lta/admin');
}

/**
 * Opens the 3-day bonus window and announces it. If the window is already open
 * (Telegram failed last time), only retries the announce.
 */
export async function openBonusNominationWindowAction(): Promise<
  ActionResult<{ changed: boolean; endsAt: string }>
> {
  let announcing = false;
  try {
    await requireAdmin();
    const result = await openBonusNominationWindow();
    revalidateLta();
    announcing = true;
    await notifyBonusOpened(result.window.openedAt!, result.window.endsAt!);
    return {
      ok: true,
      changed: result.changed,
      endsAt: result.window.endsAt!.toISOString(),
    };
  } catch (error) {
    console.error('[imdb-lta] openBonusNominationWindow failed:', error);
    if (announcing) {
      return {
        ok: false,
        error: `Nominación extra abierta, pero Telegram falló${telegramDetail(error)}. Volvé a tocar el botón para reintentar el anuncio.`,
      };
    }
    return failure(error, 'No se pudo abrir la nominación extra');
  }
}

/** Closes the window and announces it. A repeat press only retries the announce. */
export async function closeBonusNominationWindowAction(): Promise<
  ActionResult<{ changed: boolean }>
> {
  let announcing = false;
  try {
    await requireAdmin();
    const result = await closeBonusNominationWindow();
    revalidateLta();
    announcing = true;
    await notifyBonusClosed(result.window.closedAt!);
    return { ok: true, changed: result.changed };
  } catch (error) {
    console.error('[imdb-lta] closeBonusNominationWindow failed:', error);
    if (announcing) {
      return {
        ok: false,
        error: `Nominación extra cerrada, pero Telegram falló${telegramDetail(error)}. Volvé a tocar el botón para reintentar el aviso.`,
      };
    }
    return failure(error, 'No se pudo cerrar la nominación extra');
  }
}

export async function addBonusNominationAction(
  movieId: number
): Promise<ActionResult<{ title: string }>> {
  try {
    const session = await requireUser();
    const validated = movieIdSchema.parse({ movieId });
    const { movie } = await addBonusNomination(
      session.user.id,
      validated.movieId
    );
    revalidateLta();
    return { ok: true, title: movie.title };
  } catch (error) {
    return failure(error, 'No se pudo sumar la película');
  }
}

/** DB-only typeahead; never hits TMDB. */
export async function searchBonusCandidatesAction(
  rawQuery: string
): Promise<BonusCandidate[]> {
  await requireUser();
  const { query } = searchNominationsQuerySchema.parse({ query: rawQuery });
  return searchBonusCandidates(query);
}

/** Enter-key lookup; an IMDb ID missing from the DB is imported from TMDB. */
export async function lookupBonusCandidateAction(
  rawQuery: string
): Promise<BonusCandidateLookup> {
  await requireUser();
  const { query } = lookupMovieQuerySchema.parse({ query: rawQuery });
  return lookupBonusCandidate(query);
}
