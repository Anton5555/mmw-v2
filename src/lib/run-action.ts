import * as Sentry from '@sentry/nextjs';
import { unstable_isUnrecognizedActionError } from 'next/navigation';
import { toast } from 'sonner';
import type { ActionResult } from '@/lib/errors';

/** Shown when the action call itself fails (network). */
export const CONNECTION_ERROR = 'No se pudo conectar. Probá de nuevo.';

/** Shown when the page is from an older deploy: only a reload fixes it. */
export const NEW_VERSION_ERROR = 'Hay una versión nueva. Recargá la página.';

/**
 * Awaits a server action result. A failure shows its message as a toast and
 * returns `null`; a success returns the result (and toasts `opts.success` when
 * given). If the call itself fails the error goes to Sentry and the member sees
 * a connection message, or a reload button when the page is from an older deploy.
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
    if (unstable_isUnrecognizedActionError(error)) {
      // Stays until they reload; the id keeps repeated tries from stacking.
      toast.error(NEW_VERSION_ERROR, {
        id: 'new-version',
        duration: Number.POSITIVE_INFINITY,
        action: { label: 'Recargar', onClick: () => window.location.reload() },
      });
    } else {
      toast.error(CONNECTION_ERROR);
    }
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
