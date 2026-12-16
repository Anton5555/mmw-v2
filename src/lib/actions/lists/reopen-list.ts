'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { revalidatePath, updateTag } from 'next/cache';
import { getListById, setListStatus } from '@/lib/api/lists';
import { canReopenList } from '@/lib/lists/permissions';
import {
  NOT_AUTHORIZED,
  toFailure,
  type ListActionResult,
} from '@/lib/lists/action-result';
import { listIdInputSchema, type ListIdInput } from '@/lib/validations/lists';

export async function reopenListAction(input: ListIdInput): Promise<ListActionResult> {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session?.user) {
      return { ok: false, error: NOT_AUTHORIZED };
    }

    const { listId } = listIdInputSchema.parse(input);

    const list = await getListById({ id: listId });
    if (!list) {
      return { ok: false, error: 'Lista no encontrada' };
    }

    if (!canReopenList(list, { userId: session.user.id, role: session.user.role })) {
      return { ok: false, error: NOT_AUTHORIZED };
    }

    const changed = await setListStatus({
      listId,
      from: 'CLOSED',
      to: 'OPEN',
    });
    if (!changed) {
      return {
        ok: false,
        error: 'La lista cambió de estado. Recargá la página.',
      };
    }

    revalidatePath('/lists');

    updateTag('lists');
    revalidatePath('/home');
    revalidatePath(`/lists/${listId}`);
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al reabrir la lista');
  }
}
