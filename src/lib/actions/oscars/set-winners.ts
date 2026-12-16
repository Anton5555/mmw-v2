'use server';

import { auth } from '@/lib/auth';
import {
  setSingleWinnerSchema,
  type SetSingleWinnerFormValues,
} from '@/lib/validations/oscars';
import { revalidatePath, updateTag } from 'next/cache';
import { headers } from 'next/headers';
import { prisma } from '@/lib/db';

type SetSingleWinnerResult = { ok: true } | { ok: false; error: string };

export async function setSingleWinnerAction(
  input: SetSingleWinnerFormValues
): Promise<SetSingleWinnerResult> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return { ok: false, error: 'No autorizado' };
  }

  if (session.user.role !== 'admin') {
    return { ok: false, error: 'No tienes permisos para realizar esta acción' };
  }

  const parsed = setSingleWinnerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Datos inválidos' };
  }
  const { editionId, categoryId, nomineeId } = parsed.data;

  const edition = await prisma.oscarEdition.findUnique({
    where: { id: editionId },
    select: { id: true },
  });

  if (!edition) {
    return { ok: false, error: 'Edición no encontrada' };
  }

  const category = await prisma.oscarCategory.findFirst({
    where: { id: categoryId, editionId },
    select: { id: true, winnerId: true },
  });

  if (!category) {
    return { ok: false, error: 'Categoría no encontrada' };
  }

  if (category.winnerId != null) {
    return { ok: false, error: 'Esta categoría ya tiene un ganador asignado' };
  }

  const nominee = await prisma.oscarNominee.findFirst({
    where: { id: nomineeId, categoryId },
    select: { id: true },
  });

  if (!nominee) {
    return { ok: false, error: 'El nominado no pertenece a esta categoría' };
  }

  try {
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

    return { ok: true };
  } catch (error) {
    console.error('Error setting winner:', error);
    return { ok: false, error: 'Error al guardar el ganador' };
  }
}
