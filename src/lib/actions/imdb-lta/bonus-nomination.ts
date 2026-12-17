'use server';

import { revalidatePath } from 'next/cache';
import {
  addBonusNomination,
  closeBonusNominationWindow,
  lookupBonusCandidate,
  openBonusNominationWindow,
  searchBonusCandidates,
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
import { AppError, serverAction } from '@/lib/errors';
import { TelegramSendError } from '@/lib/utils/telegram-error';
import { requireAdmin, requireUser } from '@/lib/auth-guards';

/** `: <detail>` of a failed Telegram send. Anything else is a bug: rethrow it. */
function telegramDetail(error: unknown): string {
  if (!(error instanceof TelegramSendError)) throw error;
  return error.detail ? `: ${error.detail}` : '';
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
export async function openBonusNominationWindowAction() {
  return serverAction(
    {
      name: 'openBonusNominationWindowAction',
      fallback: 'No se pudo abrir la nominación extra',
    },
    async () => {
      await requireAdmin();
      const result = await openBonusNominationWindow();
      revalidateLta();
      try {
        await notifyBonusOpened(result.window.openedAt!, result.window.endsAt!);
      } catch (error) {
        throw new AppError(
          `Nominación extra abierta, pero Telegram falló${telegramDetail(error)}. Volvé a tocar el botón para reintentar el anuncio.`
        );
      }
      return {
        changed: result.changed,
        endsAt: result.window.endsAt!.toISOString(),
      };
    }
  );
}

/** Closes the window and announces it. A repeat press only retries the announce. */
export async function closeBonusNominationWindowAction() {
  return serverAction(
    {
      name: 'closeBonusNominationWindowAction',
      fallback: 'No se pudo cerrar la nominación extra',
    },
    async () => {
      await requireAdmin();
      const result = await closeBonusNominationWindow();
      revalidateLta();
      try {
        await notifyBonusClosed(result.window.closedAt!);
      } catch (error) {
        throw new AppError(
          `Nominación extra cerrada, pero Telegram falló${telegramDetail(error)}. Volvé a tocar el botón para reintentar el aviso.`
        );
      }
      return { changed: result.changed };
    }
  );
}

export async function addBonusNominationAction(movieId: number) {
  return serverAction(
    {
      name: 'addBonusNominationAction',
      fallback: 'No se pudo sumar la película',
    },
    async () => {
      const session = await requireUser();
      const validated = movieIdSchema.parse({ movieId });
      const { movie } = await addBonusNomination(
        session.user.id,
        validated.movieId
      );
      revalidateLta();
      return { title: movie.title };
    }
  );
}

/** DB-only typeahead; never hits TMDB. */
export async function searchBonusCandidatesAction(rawQuery: string) {
  return serverAction(
    {
      name: 'searchBonusCandidatesAction',
      fallback: 'No se pudo buscar. Probá de nuevo.',
    },
    async () => {
      await requireUser();
      const { query } = searchNominationsQuerySchema.parse({ query: rawQuery });
      return { candidates: await searchBonusCandidates(query) };
    }
  );
}

/** Enter-key lookup; an IMDb ID missing from the DB is imported from TMDB. */
export async function lookupBonusCandidateAction(rawQuery: string) {
  return serverAction(
    {
      name: 'lookupBonusCandidateAction',
      fallback: 'No pudimos buscar esa película. Probá de nuevo.',
    },
    async () => {
      await requireUser();
      const { query } = lookupMovieQuerySchema.parse({ query: rawQuery });
      return { lookup: await lookupBonusCandidate(query) };
    }
  );
}
