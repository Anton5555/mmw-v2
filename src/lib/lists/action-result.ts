import { ZodError } from 'zod';

/** An expected failure whose message is safe to show to the user. */
export class ListActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ListActionError';
  }
}

// Production replaces thrown server action messages with React #441, so list
// actions return the error for the UI to show instead of throwing it.
// `telegramFailed`: the action worked but its awaited Telegram post did not.
export type ListActionResult =
  | { ok: true; telegramFailed?: true }
  | { ok: false; error: string };

export const NOT_AUTHORIZED = 'No autorizado';

/**
 * Turns a caught error into a result. Expected errors keep their message;
 * anything else is logged and replaced by `fallback` (`exposeMessage` keeps
 * the message, for admin-only actions that always showed it).
 */
export function toFailure(
  error: unknown,
  fallback: string,
  { exposeMessage = false }: { exposeMessage?: boolean } = {}
): { ok: false; error: string } {
  if (error instanceof ListActionError) {
    return { ok: false, error: error.message };
  }
  if (error instanceof ZodError) {
    return { ok: false, error: 'Los datos enviados no son válidos' };
  }
  console.error(fallback, error);
  if (exposeMessage && error instanceof Error && error.message) {
    return { ok: false, error: error.message };
  }
  return { ok: false, error: fallback };
}
