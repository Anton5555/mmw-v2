'use server';

import { submitBallotSchema, type SubmitBallotFormValues } from '@/lib/validations/oscars';
import { revalidatePath, updateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { sendBallotEmail } from '@/lib/utils/emails';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

async function submitBallot(input: SubmitBallotFormValues) {
  const session = await requireUser();

  // Validate input
  const validatedInput = submitBallotSchema.parse(input);

  // Check if edition is active
  const edition = await prisma.oscarEdition.findUnique({
    where: {
      id: validatedInput.editionId,
    },
    select: {
      isActive: true,
      ceremonyDate: true,
      year: true,
    },
  });

  if (!edition) {
    throw new AppError('Edición no encontrada');
  }

  if (!edition.isActive) {
    throw new AppError('Esta edición ya no acepta votos');
  }

  // Check if form is available (blocked 3 hours before ceremony)
  if (edition.ceremonyDate) {
    const now = new Date();
    const ceremony = new Date(edition.ceremonyDate);
    const hoursBefore = 3;
    const cutoffTime = new Date(ceremony.getTime() - hoursBefore * 60 * 60 * 1000);

    if (now >= cutoffTime) {
      throw new AppError(
        `El formulario está bloqueado. Se bloquea 3 horas antes de la ceremonia. Ceremonia: ${ceremony.toLocaleString('es-ES', {
          dateStyle: 'long',
          timeStyle: 'short',
          timeZone: 'America/Los_Angeles',
        })} (hora de Los Ángeles)`
      );
    }
  }

  // Get all categories for this edition to validate selections
  const categories = await prisma.oscarCategory.findMany({
    where: {
      editionId: validatedInput.editionId,
    },
    select: {
      id: true,
    },
  });

  // An edition without nominees cannot be voted (an empty ballot would pass the checks below)
  if (categories.length === 0) {
    throw new AppError('Todavía no están las nominaciones');
  }

  // Validate that all categories have selections
  const categoryIds = new Set(categories.map((c) => c.id.toString()));
  const selectionCategoryIds = new Set(Object.keys(validatedInput.selections));

  if (categoryIds.size !== selectionCategoryIds.size) {
    throw new AppError('Debes seleccionar un nominado para cada categoría');
  }

  for (const categoryId of categoryIds) {
    if (!selectionCategoryIds.has(categoryId)) {
      throw new AppError(`Falta la selección para la categoría ${categoryId}`);
    }
  }

  // Validate that all nominee IDs exist and belong to their categories
  for (const [categoryIdStr, nomineeId] of Object.entries(validatedInput.selections)) {
    const categoryId = parseInt(categoryIdStr, 10);
    const nominee = await prisma.oscarNominee.findFirst({
      where: {
        id: nomineeId,
        categoryId,
      },
      select: {
        id: true,
      },
    });

    if (!nominee) {
      throw new AppError(`El nominado ${nomineeId} no pertenece a la categoría ${categoryId}`);
    }
  }

  // Create ballot and picks in a transaction
  try {
    const result = await prisma.$transaction(async (tx) => {
      // Create ballot
      const ballot = await tx.oscarBallot.create({
        data: {
          userId: session.user.id,
          editionId: validatedInput.editionId,
        },
      });

      // Create picks
      const picks = await Promise.all(
        Object.entries(validatedInput.selections).map(([categoryIdStr, nomineeId]) =>
          tx.oscarPick.create({
            data: {
              ballotId: ballot.id,
              categoryId: parseInt(categoryIdStr, 10),
              nomineeId,
            },
          })
        )
      );

      return { ballot, picks };
    });

    revalidatePath('/oscars');
    revalidatePath('/oscars/results');
    updateTag('oscars');

    // Send email with ballot choices (don't block on email errors)
    try {
      // Fetch complete ballot data for email
      const ballotForEmail = await prisma.oscarBallot.findUnique({
        where: {
          id: result.ballot.id,
        },
        include: {
          picks: {
            include: {
              nominee: {
                select: {
                  name: true,
                  filmTitle: true,
                },
              },
              category: {
                select: {
                  name: true,
                  order: true,
                },
              },
            },
            orderBy: {
              category: {
                order: 'asc',
              },
            },
          },
        },
      });

      if (ballotForEmail && session.user.email) {
        await sendBallotEmail({
          to: session.user.email,
          userName: session.user.name || 'Usuario',
          editionYear: edition.year,
          picks: ballotForEmail.picks.map((pick) => ({
            category: {
              name: pick.category.name,
            },
            nominee: {
              name: pick.nominee.name,
              filmTitle: pick.nominee.filmTitle,
            },
          })),
        });
      }
    } catch (emailError) {
      // Log email error but don't fail the submission
      console.error('Error sending ballot email:', emailError);
    }

    return { ballotId: result.ballot.id };
  } catch (error: unknown) {
    // Handle unique constraint violation (user already voted)
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      throw new AppError('Ya has enviado Los Oscalos para esta edición');
    }
    throw error;
  }
}

export async function submitBallotAction(input: SubmitBallotFormValues) {
  return serverAction(
    { name: 'submitBallotAction', fallback: 'Error al enviar Los Oscalos' },
    () => submitBallot(input)
  );
}
