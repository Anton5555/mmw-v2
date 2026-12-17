'use server';

import { revalidatePath } from 'next/cache';
import { getListById } from '@/lib/api/lists';
import {
  isListOpenAnnounced,
  notifyListOpened,
} from '@/lib/api/list-notifications';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import { TelegramSendError } from '@/lib/utils/telegram-error';
import { listIdInputSchema, type ListIdInput } from '@/lib/validations/lists';

/** Admin retry for an announcement that failed when the list was created. */
export async function resendListAnnouncementAction(input: ListIdInput) {
  return serverAction(
    {
      name: 'resendListAnnouncementAction',
      fallback: 'Error al reenviar el anuncio',
    },
    async () => {
      await requireAdmin();

      const { listId } = listIdInputSchema.parse(input);

      const list = await getListById({ id: listId });
      if (!list) {
        throw new AppError('Lista no encontrada');
      }
      if (list.status !== 'OPEN') {
        throw new AppError('La lista ya no está abierta');
      }
      if (await isListOpenAnnounced(listId)) {
        throw new AppError('El anuncio ya se envió');
      }

      try {
        await notifyListOpened(listId);
      } catch (error) {
        // Anything but a failed send is a bug: serverAction reports it.
        if (!(error instanceof TelegramSendError)) throw error;
        throw new AppError('No se pudo enviar el anuncio de Telegram');
      }

      revalidatePath(`/lists/${listId}`);
      return {};
    }
  );
}
