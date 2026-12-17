'use server';

import { logBackgroundTelegramError } from '@/lib/utils/telegram-error';
import { after } from 'next/server';
import { notifyListClosed } from '@/lib/api/list-notifications';
import { revalidatePath, updateTag } from 'next/cache';
import { getListById, setListStatus } from '@/lib/api/lists';
import { canCloseList } from '@/lib/lists/permissions';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { listIdInputSchema, type ListIdInput } from '@/lib/validations/lists';

export async function closeListAction(input: ListIdInput) {
  return serverAction(
    { name: 'closeListAction', fallback: 'Error al cerrar la lista' },
    async () => {
      const session = await requireUser();

      const { listId } = listIdInputSchema.parse(input);

      const list = await getListById({ id: listId });
      if (!list) {
        throw new AppError('Lista no encontrada');
      }

      if (
        !canCloseList(list, {
          userId: session.user.id,
          role: session.user.role,
        })
      ) {
        throw new AppError(NOT_AUTHORIZED);
      }

      const changed = await setListStatus({
        listId,
        from: 'OPEN',
        to: 'CLOSED',
      });
      if (!changed) {
        throw new AppError('La lista cambió de estado. Recargá la página.');
      }

      // The time keys the Telegram post: a reopened list that closes again posts again.
      const closedAt = new Date();
      after(() =>
        notifyListClosed(listId, closedAt).catch((error) => {
          logBackgroundTelegramError('Failed to post the list close on Telegram:', error);
        })
      );

      revalidatePath('/lists');

      updateTag('lists');
      revalidatePath('/home');
      revalidatePath(`/lists/${listId}`);
      return {};
    }
  );
}
