'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { getListById, setListStatus } from '@/lib/api/lists';
import { canReopenList } from '@/lib/lists/permissions';
import { AppError, NOT_AUTHORIZED, serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';
import { listIdInputSchema, type ListIdInput } from '@/lib/validations/lists';

export async function reopenListAction(input: ListIdInput) {
  return serverAction(
    { name: 'reopenListAction', fallback: 'Error al reabrir la lista' },
    async () => {
      const session = await requireUser();

      const { listId } = listIdInputSchema.parse(input);

      const list = await getListById({ id: listId });
      if (!list) {
        throw new AppError('Lista no encontrada');
      }

      if (
        !canReopenList(list, {
          userId: session.user.id,
          role: session.user.role,
        })
      ) {
        throw new AppError(NOT_AUTHORIZED);
      }

      const changed = await setListStatus({
        listId,
        from: 'CLOSED',
        to: 'OPEN',
      });
      if (!changed) {
        throw new AppError('La lista cambió de estado. Recargá la página.');
      }

      revalidatePath('/lists');

      updateTag('lists');
      revalidatePath('/home');
      revalidatePath(`/lists/${listId}`);
      return {};
    }
  );
}
