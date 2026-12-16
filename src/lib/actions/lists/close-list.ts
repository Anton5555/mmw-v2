'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { notifyListClosed } from '@/lib/api/list-notifications';
import { revalidatePath, updateTag } from 'next/cache';
import { getListById, setListStatus } from '@/lib/api/lists';
import { canCloseList } from '@/lib/lists/permissions';
import {
  NOT_AUTHORIZED,
  toFailure,
  type ListActionResult,
} from '@/lib/lists/action-result';
import { listIdInputSchema, type ListIdInput } from '@/lib/validations/lists';

export async function closeListAction(input: ListIdInput): Promise<ListActionResult> {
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

    if (!canCloseList(list, { userId: session.user.id, role: session.user.role })) {
      return { ok: false, error: NOT_AUTHORIZED };
    }

    const changed = await setListStatus({
      listId,
      from: 'OPEN',
      to: 'CLOSED',
    });
    if (!changed) {
      return {
        ok: false,
        error: 'La lista cambió de estado. Recargá la página.',
      };
    }

    // The time keys the Telegram post: a reopened list that closes again posts again.
    const closedAt = new Date();
    after(() =>
      notifyListClosed(listId, closedAt).catch((error) => {
        console.error('Failed to post the list close on Telegram:', error);
      })
    );

    revalidatePath('/lists');

    updateTag('lists');
    revalidatePath('/home');
    revalidatePath(`/lists/${listId}`);
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al cerrar la lista');
  }
}
