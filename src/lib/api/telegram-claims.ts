import { prisma } from '@/lib/db';
import { sendTelegramMessage } from '@/lib/utils/telegram';
import { isUniqueViolation } from '@/lib/prisma-unique';
import { withTelegramError } from '@/lib/utils/telegram-error';

/** Takes the send-once key. A unique violation means it was already claimed. */
async function claimNotification(key: string): Promise<boolean> {
  try {
    await prisma.imdbLtaNotification.create({ data: { key } });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

async function releaseNotification(key: string): Promise<void> {
  await prisma.imdbLtaNotification.deleteMany({ where: { key } });
}

/**
 * Claims `key`, then posts `message` to `chatId`. A failed send releases the
 * claim so the post can be retried, and rethrows. Returns whether it sent:
 * `false` means the key was already claimed.
 */
export async function sendClaimed(
  chatId: string,
  key: string,
  message: string
): Promise<boolean> {
  const claimed = await claimNotification(key);
  if (!claimed) return false;

  try {
    await withTelegramError(() => sendTelegramMessage(message, { chatId }));
  } catch (error) {
    await releaseNotification(key);
    throw error;
  }
  return true;
}
