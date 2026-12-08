'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { getListById } from '@/lib/api/lists';
import {
  isListOpenAnnounced,
  notifyListOpened,
} from '@/lib/api/list-notifications';
import {
  NOT_AUTHORIZED,
  toFailure,
  type ListActionResult,
} from '@/lib/lists/action-result';
import { listIdInputSchema, type ListIdInput } from '@/lib/validations/lists';

/** Admin retry for an announcement that failed when the list was created. */
export async function resendListAnnouncementAction(
  input: ListIdInput
): Promise<ListActionResult> {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session?.user || session.user.role !== 'admin') {
      return { ok: false, error: NOT_AUTHORIZED };
    }

    const { listId } = listIdInputSchema.parse(input);

    const list = await getListById({ id: listId });
    if (!list) {
      return { ok: false, error: 'Lista no encontrada' };
    }
    if (list.status !== 'OPEN') {
      return { ok: false, error: 'La lista ya no está abierta' };
    }
    if (await isListOpenAnnounced(listId)) {
      return { ok: false, error: 'El anuncio ya se envió' };
    }

    try {
      await notifyListOpened(listId);
    } catch (error) {
      console.error('Failed to resend the list announcement:', error);
      return { ok: false, error: 'No se pudo enviar el anuncio de Telegram' };
    }

    revalidatePath(`/lists/${listId}`);
    return { ok: true };
  } catch (error) {
    return toFailure(error, 'Error al reenviar el anuncio');
  }
}
