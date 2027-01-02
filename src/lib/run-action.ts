import * as Sentry from '@sentry/nextjs';
import { toast } from 'sonner';
import type { ActionResult } from '@/lib/errors';

/** Shown when the action call itself fails (network, deploy skew). */
export const CONNECTION_ERROR = 'No se pudo conectar. Probá de nuevo.';
/** The tab is older than the last deploy, so retrying can't work. */
const STALE_APP_ERROR =
  'Hay una versión nueva de la app. Recargá la página y probá de nuevo.';

/**
 * Awaits a server action result. A failure shows its message as a toast and
 * returns `null`; a success returns the result (and toasts `opts.success` when
 * given). If the call itself fails (network, deploy skew) the error goes to
 * Sentry and the member sees a connection message, or is asked to reload when
 * the server no longer knows the action.
 *
 * Use it when a toast is enough. Check `result.ok` yourself where the failure
 * needs custom UI (an inline form error, a rollback), but still handle the
 * rejected promise.
 */
export async function runAction<T>(
  promise: Promise<ActionResult<T>>,
  opts?: { success?: string }
): Promise<(ActionResult<T> & { ok: true }) | null> {
  let result: ActionResult<T>;
  try {
    result = await promise;
  } catch (error) {
    Sentry.captureException(error);
    // Not Next's `unstable_isUnrecognizedActionError`: tests that mock
    // `next/navigation` don't export it, and Next sets this name itself.
    const stale =
      error instanceof Error && error.name === 'UnrecognizedActionError';
    toast.error(stale ? STALE_APP_ERROR : CONNECTION_ERROR);
    return null;
  }
  if (!result.ok) {
    toast.error(result.error);
    return null;
  }
  if (opts?.success) {
    toast.success(opts.success);
  }
  return result;
}
