'use server';

import { UpdateBoardPostReorderFormValues } from '@/lib/validations/board';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { BOARD_ENABLED } from '@/lib/config/features';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function reorderBoardPostsAction(
  input: UpdateBoardPostReorderFormValues
) {
  return serverAction(
    {
      name: 'reorderBoardPostsAction',
      fallback: 'Error al guardar el orden del tablero',
    },
    async () => {
      if (!BOARD_ENABLED) {
        throw new AppError('Tablero deshabilitado');
      }

      await requireUser();

      // Update all posts in a transaction
      await prisma.$transaction(
        input.map(({ id, order }) =>
          prisma.boardPost.update({
            where: { id },
            data: { order },
          })
        )
      );

      revalidatePath('/board');

      return {};
    }
  );
}
