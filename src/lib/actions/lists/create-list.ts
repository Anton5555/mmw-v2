'use server';

import {
  createListFormSchema,
  type CreateListFormValues,
} from '@/lib/validations/lists';
import { revalidatePath, updateTag } from 'next/cache';
import { createList, createOpenList } from '@/lib/api/lists';
import { notifyListOpened } from '@/lib/api/list-notifications';
import { serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import { logBackgroundTelegramError } from '@/lib/utils/telegram-error';

export async function createListAction(input: CreateListFormValues) {
  return serverAction(
    { name: 'createListAction', fallback: 'Error al crear la lista' },
    async () => {
      const session = await requireAdmin();

      const data = createListFormSchema.parse(input);

      if (data.mode !== 'open') {
        await createList({ data, createdById: session.user.id });
        revalidatePath('/lists');
        updateTag('lists');
        return {};
      }

      const list = await createOpenList({ data, createdById: session.user.id });
      revalidatePath('/lists');
      updateTag('lists');

      // Awaited so the admin knows if the announcement failed. The list exists
      // either way; "Reenviar anuncio" on the list page retries it.
      try {
        await notifyListOpened(list.id);
      } catch (error) {
        // A Telegram failure was already logged by the send; anything else
        // (a query, the claim) must reach Sentry. The list exists either way.
        logBackgroundTelegramError(
          'Failed to announce the open list on Telegram:',
          error
        );
        return { telegramFailed: true as const };
      }
      return {};
    }
  );
}
