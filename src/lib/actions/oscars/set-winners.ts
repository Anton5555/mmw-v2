'use server';

import {
  setSingleWinnerSchema,
  type SetSingleWinnerFormValues,
} from '@/lib/validations/oscars';
import { revalidatePath, updateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';

export async function setSingleWinnerAction(input: SetSingleWinnerFormValues) {
  return serverAction(
    {
      name: 'setSingleWinnerAction',
      fallback: 'Error al guardar el ganador',
    },
    async () => {
      await requireAdmin();

      const { editionId, categoryId, nomineeId } =
        setSingleWinnerSchema.parse(input);

      const edition = await prisma.oscarEdition.findUnique({
        where: { id: editionId },
        select: { id: true },
      });

      if (!edition) {
        throw new AppError('Edición no encontrada');
      }

      const category = await prisma.oscarCategory.findFirst({
        where: { id: categoryId, editionId },
        select: { id: true, winnerId: true },
      });

      if (!category) {
        throw new AppError('Categoría no encontrada');
      }

      if (category.winnerId != null) {
        throw new AppError('Esta categoría ya tiene un ganador asignado');
      }

      const nominee = await prisma.oscarNominee.findFirst({
        where: { id: nomineeId, categoryId },
        select: { id: true },
      });

      if (!nominee) {
        throw new AppError('El nominado no pertenece a esta categoría');
      }

      await prisma.$transaction(async (tx) => {
        await tx.oscarCategory.update({
          where: { id: categoryId },
          data: { winnerId: nomineeId },
        });

        await tx.$executeRaw`
          UPDATE "OscarBallot" b
          SET score = (
            SELECT COUNT(*)::int
            FROM "OscarPick" p
            JOIN "OscarCategory" c ON p."categoryId" = c.id
            WHERE p."ballotId" = b.id
              AND c."winnerId" IS NOT NULL
              AND p."nomineeId" = c."winnerId"
          )
          WHERE b."editionId" = ${editionId}
        `;
      });

      revalidatePath('/oscars');
      revalidatePath('/oscars/admin');
      revalidatePath('/oscars/results');
      updateTag('oscars');

      return {};
    }
  );
}
