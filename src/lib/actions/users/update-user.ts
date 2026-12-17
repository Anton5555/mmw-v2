'use server';

import { ProfileFormValues } from '@/lib/validations/users';
import { updateUser } from '@/lib/api/users';
import { revalidatePath, updateTag } from 'next/cache';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { ZodError } from 'zod';
import { AvatarValidationError } from '@/lib/uploads/avatar';

export type UpdateUserResult = { ok: true } | { ok: false; error: string };

// Production replaces a thrown message with React #441, so failures are returned.
export const updateUserAction = async (
  parsedInput: ProfileFormValues
): Promise<UpdateUserResult> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return { ok: false, error: 'No autorizado' };

  try {
    const result = await updateUser(parsedInput);

    await auth.api.updateUser({
      headers: await headers(),
      body: {
        name: result.name,
        image: result.image,
      },
    });

    revalidatePath('/');
    updateTag('members');
    return { ok: true };
  } catch (error) {
    if (error instanceof AvatarValidationError) {
      return { ok: false, error: error.message };
    }
    if (error instanceof ZodError) {
      return { ok: false, error: 'Revisá los datos del perfil.' };
    }
    console.error('Profile update error:', error);
    return { ok: false, error: 'No pudimos actualizar el perfil.' };
  }
};
