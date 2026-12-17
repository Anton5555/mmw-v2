'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { BOARD_ENABLED } from '@/lib/config/features';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function deleteBoardPostAction(postId: string) {
  return serverAction(
    { name: 'deleteBoardPostAction', fallback: 'No se pudo eliminar el post-it' },
    async () => {
      if (!BOARD_ENABLED) {
        throw new AppError('Tablero deshabilitado');
      }

      const session = await requireUser();

      // Check if post exists and user owns it
      const existingPost = await prisma.boardPost.findUnique({
        where: { id: postId },
        select: { createdBy: true },
      });

      if (!existingPost) {
        throw new AppError('Post no encontrado');
      }

      if (existingPost.createdBy !== session.user.id) {
        throw new AppError(NOT_AUTHORIZED);
      }

      await prisma.boardPost.delete({
        where: { id: postId },
      });

      revalidatePath('/board');

      return {};
    }
  );
}
