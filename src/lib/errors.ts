import * as Sentry from '@sentry/nextjs';
import { unstable_rethrow } from 'next/navigation';
import { ZodError } from 'zod';

/**
 * An expected failure whose message is safe to show to the user. Never put
 * action input, a password, the VIP code or a score in the message. A plain
 * `Error` is a bug: Sentry gets it and the user sees the action's fallback.
 */
export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppError';
  }
}

export type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

export const NOT_AUTHORIZED = 'No autorizado';

type ActionMeta = {
  /** Sentry tag `action`. Never include input. */
  name: string;
  /** Spanish text shown when the error is not an `AppError`. */
  fallback: string;
};

/**
 * Turns a caught error into a failure result. `AppError` and `ZodError` are
 * expected and send nothing to Sentry. Anything else is a bug: it is logged
 * with the action name as a tag (the server `captureConsoleIntegration` turns
 * that into one Sentry event) and the user sees `fallback`. Only the error is
 * logged, never the action's arguments.
 */
function toActionFailure(
  error: unknown,
  { name, fallback }: ActionMeta
): { ok: false; error: string } {
  if (error instanceof AppError) {
    return { ok: false, error: error.message };
  }
  if (error instanceof ZodError) {
    return { ok: false, error: 'Los datos enviados no son válidos' };
  }
  Sentry.withScope((scope) => {
    scope.setTag('action', name);
    console.error(`[action] ${name} failed:`, error);
  });
  return { ok: false, error: fallback };
}

/**
 * Wraps the body of a `'use server'` export. Returns `{ ok: true, ...fn() }`
 * or `{ ok: false, error }`, so production never replaces the message with
 * React #441. `fn` authenticates itself (`requireUser` / `requireAdmin`) and
 * returns an object; wrap a plain value as `{ data }`.
 */
export async function serverAction<T extends object>(
  meta: ActionMeta,
  fn: () => Promise<T>
): Promise<ActionResult<T>> {
  try {
    return { ok: true as const, ...(await fn()) };
  } catch (error) {
    // redirect(), notFound(), forbidden() and unauthorized() must reach Next.
    unstable_rethrow(error);
    return toActionFailure(error, meta);
  }
}
