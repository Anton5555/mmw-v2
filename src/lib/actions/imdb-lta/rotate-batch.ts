'use server';

import { revalidatePath } from 'next/cache';
import {
  announcePendingBatches,
  announceQueueEmpty,
  getOpenBatch,
  rotateBatch,
} from '@/lib/api/imdb-lta-batches';
import { AppError, serverAction } from '@/lib/errors';
import { TelegramSendError, withTelegramError } from '@/lib/utils/telegram-error';
import { requireAdmin } from '@/lib/auth-guards';

function revalidateLta() {
  revalidatePath('/imdb-lta');
  revalidatePath('/imdb-lta/lote');
  revalidatePath('/imdb-lta/rate');
  revalidatePath('/imdb-lta/ranking');
}

/**
 * Rotate to the next batch and post to Telegram.
 * If the current open batch was never announced (e.g. Telegram failed last time),
 * only retries the announce — does not open another batch.
 */
export async function rotateBatchNowAction() {
  return serverAction(
    { name: 'rotateBatchNowAction', fallback: 'No se pudo rotar el lote' },
    async () => {
      await requireAdmin();

      const open = await getOpenBatch();
      if (open && open.batch.announcedAt === null) {
        const announce = await announcePendingBatches();
        if (announce.errors.length > 0) {
          throw new AppError(
            `Telegram falló de nuevo: ${announce.errors.join('; ')}`
          );
        }
        revalidateLta();
        return {
          rotation: {
            rotated: false,
            reason: 'Reintentó el anuncio del lote abierto',
            openedBatchNumber: open.batch.number,
          },
          announce,
        };
      }

      const rotation = await rotateBatch();
      const announce = await announcePendingBatches();

      if (rotation.queueEmpty && rotation.closedBatchId) {
        try {
          await withTelegramError(announceQueueEmpty);
        } catch (error) {
          if (!(error instanceof TelegramSendError)) throw error;
          throw new AppError(
            `Lote cerrado, pero el aviso de Telegram falló${error.detail ? `: ${error.detail}` : ''}`
          );
        }
      }

      if (announce.errors.length > 0) {
        throw new AppError(
          `Lote rotado pero Telegram falló: ${announce.errors.join('; ')}. Volvé a tocar el botón para reintentar el anuncio sin abrir otro lote.`
        );
      }

      revalidateLta();
      return { rotation, announce };
    }
  );
}
