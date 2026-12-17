'use server';

import { ProfileFormValues } from '@/lib/validations/users';
import { updateUser } from '@/lib/api/users';
import { revalidatePath, updateTag } from 'next/cache';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { ZodError } from 'zod';
import { AppError, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export const updateUserAction = async (parsedInput: ProfileFormValues) =>
  serverAction(
    {
      name: 'updateUserAction',
      fallback: 'No pudimos actualizar el perfil.',
    },
    async () => {
      await requireUser();

      // AvatarValidationError is an AppError, so its own message reaches the user.
      const result = await updateUser(parsedInput).catch((error: unknown) => {
        if (error instanceof ZodError) {
          throw new AppError('Revisá los datos del perfil.');
        }
        throw error;
      });

      await auth.api.updateUser({
        headers: await headers(),
        body: {
          name: result.name,
          image: result.image,
        },
      });

      revalidatePath('/');
      updateTag('members');
      return {};
    }
  );
