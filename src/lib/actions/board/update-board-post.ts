'use server';

import { UpdateBoardPostFormValues } from '@/lib/validations/board';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { BOARD_ENABLED } from '@/lib/config/features';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function updateBoardPostAction(input: UpdateBoardPostFormValues) {
  return serverAction(
    {
      name: 'updateBoardPostAction',
      fallback: 'Error al actualizar el post-it',
    },
    async () => {
      if (!BOARD_ENABLED) {
        throw new AppError('Tablero deshabilitado');
      }

      const session = await requireUser();

      // Check if post exists and user owns it
      const existingPost = await prisma.boardPost.findUnique({
        where: { id: input.id },
        select: { createdBy: true },
      });

      if (!existingPost) {
        throw new AppError('Post no encontrado');
      }

      if (existingPost.createdBy !== session.user.id) {
        throw new AppError(NOT_AUTHORIZED);
      }

      const updateData: {
        title?: string;
        description?: string;
      } = {};

      if (input.title !== undefined) {
        updateData.title = input.title;
      }
      if (input.description !== undefined) {
        updateData.description = input.description;
      }

      const post = await prisma.boardPost.update({
        where: { id: input.id },
        data: updateData,
        include: {
          createdByUser: {
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
            },
          },
        },
      });

      revalidatePath('/board');

      return { post };
    }
  );
}
