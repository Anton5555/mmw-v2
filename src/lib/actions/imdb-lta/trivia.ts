'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import {
  abandonTriviaGame,
  createTriviaDraft,
  discardTriviaDraft,
  rerollTriviaImage,
  rerollTriviaMovie,
  revealNextImage,
  solveTriviaGame,
  startTriviaGame,
  type TriviaActor,
} from '@/lib/api/imdb-lta-trivia';
import { serverAction } from '@/lib/errors';
import { requireAdmin, requireUser } from '@/lib/auth-guards';

const FALLBACK = 'No se pudo completar la acción';

/**
 * Admins, or the member hosting the ACTIVE game. The API checks the host
 * against the game row, so the right ends when the game does.
 */
async function requireTriviaActor(): Promise<TriviaActor> {
  const session = await requireUser();
  return {
    userId: session.user.id,
    isAdmin: session.user.role === 'admin',
  };
}

function revalidateTrivia() {
  revalidatePath('/imdb-lta/admin/trivia');
  revalidatePath('/imdb-lta/admin');
  revalidatePath('/imdb-lta/trivia');
}

const startSchema = z.object({
  gameId: z.number().int().positive(),
  backdropPath: z.string().min(1),
  focusX: z.number().finite(),
  focusY: z.number().finite(),
  hostUserId: z.string().min(1).nullable().default(null),
});

const winnerSchema = z.object({
  winnerUserId: z.string().min(1),
});

export async function createTriviaDraftAction() {
  return serverAction(
    { name: 'createTriviaDraftAction', fallback: FALLBACK },
    async () => {
      const session = await requireAdmin();
      const game = await createTriviaDraft(session.user.id);
      revalidateTrivia();
      return { gameId: game.id, number: game.number };
    }
  );
}

export async function discardTriviaDraftAction() {
  return serverAction(
    { name: 'discardTriviaDraftAction', fallback: FALLBACK },
    async () => {
      await requireAdmin();
      await discardTriviaDraft();
      revalidateTrivia();
      return {};
    }
  );
}

export async function rerollTriviaMovieAction() {
  return serverAction(
    { name: 'rerollTriviaMovieAction', fallback: FALLBACK },
    async () => {
      const session = await requireAdmin();
      const game = await rerollTriviaMovie(session.user.id);
      revalidateTrivia();
      return { gameId: game.id, number: game.number };
    }
  );
}

export async function rerollTriviaImageAction() {
  return serverAction(
    { name: 'rerollTriviaImageAction', fallback: FALLBACK },
    async () => {
      await requireAdmin();
      const game = await rerollTriviaImage();
      revalidateTrivia();
      return { gameId: game.id };
    }
  );
}

export async function startTriviaGameAction(input: unknown) {
  return serverAction(
    { name: 'startTriviaGameAction', fallback: FALLBACK },
    async () => {
      await requireAdmin();
      const { hostUserId, ...expected } = startSchema.parse(input);
      const game = await startTriviaGame(expected, hostUserId);
      revalidateTrivia();
      return { gameId: game.id, rootMessageId: game.rootMessageId };
    }
  );
}

export async function revealNextImageAction() {
  return serverAction(
    { name: 'revealNextImageAction', fallback: FALLBACK },
    async () => {
      const actor = await requireTriviaActor();
      const game = await revealNextImage(actor);
      revalidateTrivia();
      return { imageStep: game.imageStep };
    }
  );
}

export async function solveTriviaGameAction(input: unknown) {
  return serverAction(
    { name: 'solveTriviaGameAction', fallback: FALLBACK },
    async () => {
      const actor = await requireTriviaActor();
      const { winnerUserId } = winnerSchema.parse(input);
      try {
        const game = await solveTriviaGame(winnerUserId, actor);
        revalidateTrivia();
        return { gameId: game.id, status: game.status };
      } finally {
        // Also on failure: a failed Telegram send reverts the game to ACTIVE,
        // and a profile cached in between would show the answer for hours.
        updateTag(`member:${winnerUserId}`);
      }
    }
  );
}

export async function abandonTriviaGameAction() {
  return serverAction(
    { name: 'abandonTriviaGameAction', fallback: FALLBACK },
    async () => {
      const actor = await requireTriviaActor();
      const game = await abandonTriviaGame(actor);
      revalidateTrivia();
      return { gameId: game.id, status: game.status };
    }
  );
}
