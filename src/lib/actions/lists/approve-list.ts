'use server';

import { logBackgroundTelegramError } from '@/lib/utils/telegram-error';
import { after } from 'next/server';
import { notifyListApproved } from '@/lib/api/list-notifications';
import { revalidatePath, updateTag } from 'next/cache';
import { getListById, setListStatus } from '@/lib/api/lists';
import { canApproveList } from '@/lib/lists/permissions';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { listIdInputSchema, type ListIdInput } from '@/lib/validations/lists';

export async function approveListAction(input: ListIdInput) {
  return serverAction(
    { name: 'approveListAction', fallback: 'Error al aprobar la lista' },
    async () => {
      const session = await requireUser();

      const { listId } = listIdInputSchema.parse(input);

      const list = await getListById({ id: listId });
      if (!list) {
        throw new AppError('Lista no encontrada');
      }

      if (
        !canApproveList(list, {
          userId: session.user.id,
          role: session.user.role,
        })
      ) {
        throw new AppError(NOT_AUTHORIZED);
      }

      const changed = await setListStatus({
        listId,
        from: 'CLOSED',
        to: 'PUBLISHED',
      });
      if (!changed) {
        throw new AppError('La lista cambió de estado. Recargá la página.');
      }

      after(() =>
        notifyListApproved(listId).catch((error) => {
          logBackgroundTelegramError('Failed to post the list approval on Telegram:', error);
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
