'use server';

import { auth } from '@/lib/auth';
import {
  createListFormSchema,
  type CreateListFormValues,
} from '@/lib/validations/lists';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { createList, createOpenList } from '@/lib/api/lists';
import {
  NOT_AUTHORIZED,
  toFailure,
  type ListActionResult,
} from '@/lib/lists/action-result';

export async function createListAction(
  input: CreateListFormValues
): Promise<ListActionResult> {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session || session.user.role !== 'admin') {
      return { ok: false, error: NOT_AUTHORIZED };
    }

    const data = createListFormSchema.parse(input);

    if (data.mode === 'open') {
      await createOpenList({ data, createdById: session.user.id });
    } else {
      await createList({ data, createdById: session.user.id });
    }

    revalidatePath('/lists');
    return { ok: true };
  } catch (error) {
    // Admin-only: TMDB and database messages are useful to the admin.
    return toFailure(error, 'Error al crear la lista', {
      exposeMessage: true,
    });
  }
}
