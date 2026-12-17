'use server';

import { ProfileFormValues } from '@/lib/validations/users';
import { updateUser } from '@/lib/api/users';
import { revalidatePath } from 'next/cache';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export const updateUserAction = async (parsedInput: ProfileFormValues) =>
  serverAction(
    {
      name: 'updateUserAction',
      fallback: 'No pudimos actualizar el perfil.',
    },
    async () => {
      await requireUser();

      const result = await updateUser(parsedInput);

      await auth.api.updateUser({
        headers: await headers(),
        body: {
          name: result.name,
          image: result.image,
        },
      });

      revalidatePath('/');
      return {};
    }
  );
