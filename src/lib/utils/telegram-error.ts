import { AppError } from '@/lib/errors';

/** A failed Telegram send. `detail` is the Telegram error's own message. */
export class TelegramSendError extends AppError {
  readonly detail: string;

  constructor(detail: string) {
    super(
      detail ? `No se pudo enviar a Telegram: ${detail}` : 'No se pudo enviar a Telegram'
    );
    this.name = 'TelegramSendError';
    this.detail = detail;
  }
}

/**
 * A failed Telegram send as an error the admin can read. Only the Telegram
 * error's own message is added, never what was sent.
 */
export function telegramAppError(error: unknown): TelegramSendError {
  return new TelegramSendError(
    error instanceof Error && error.message ? error.message : ''
  );
}

/**
 * Runs a Telegram send and nothing else (no database work); a failure becomes
 * `TelegramSendError`.
 */
export async function withTelegramError<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (error) {
    throw telegramAppError(error);
  }
}

/**
 * For the `.catch` of a fire-and-forget Telegram post. A `TelegramSendError`
 * was already logged by the send itself, so it is only a warning here (a second
 * `console.error` would be a second Sentry event). Anything else is logged as an
 * error so it reaches Sentry.
 */
export function logBackgroundTelegramError(label: string, error: unknown): void {
  if (error instanceof TelegramSendError) {
    console.warn(label, error);
  } else {
    console.error(label, error);
  }
}
