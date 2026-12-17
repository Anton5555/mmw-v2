'use server';

import { CreateBoardPostFormValues } from '@/lib/validations/board';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { BOARD_ENABLED } from '@/lib/config/features';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export async function createBoardPostAction(input: CreateBoardPostFormValues) {
  return serverAction(
    { name: 'createBoardPostAction', fallback: 'Error al crear el post-it' },
    async () => {
      if (!BOARD_ENABLED) {
        throw new AppError('Tablero deshabilitado');
      }

      const session = await requireUser();

      // Find the maximum order value and add 1 for the new post
      const maxOrderPost = await prisma.boardPost.findFirst({
        orderBy: { order: 'desc' },
        select: { order: true },
      });

      const newOrder = maxOrderPost ? maxOrderPost.order + 1 : 0;

      const post = await prisma.boardPost.create({
        data: {
          title: input.title,
          description: input.description,
          order: newOrder,
          createdBy: session.user.id,
        },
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
