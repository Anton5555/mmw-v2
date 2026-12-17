import * as Sentry from '@sentry/nextjs';
import { toast } from 'sonner';
import type { ActionResult } from '@/lib/errors';

/** Shown when the action call itself fails (network, deploy skew). */
export const CONNECTION_ERROR = 'No se pudo conectar. Probá de nuevo.';

/**
 * Awaits a server action result. A failure shows its message as a toast and
 * returns `null`; a success returns the result (and toasts `opts.success` when
 * given). If the call itself fails (network, deploy skew) the error goes to
 * Sentry and the member sees a connection message.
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
    toast.error(CONNECTION_ERROR);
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
